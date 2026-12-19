from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Enum,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAt, UpdatedAt, UuidPk


class LessonType(StrEnum):
    TRIAL = "TRIAL"
    COURSE = "COURSE"
    EXTRA = "EXTRA"
    REFRESHER = "REFRESHER"


class SessionStatus(StrEnum):
    BOOKED = "BOOKED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"
    NO_SHOW = "NO_SHOW"


class RtoStatus(StrEnum):
    DOCUMENTS_PENDING = "DOCUMENTS_PENDING"
    WAITING = "WAITING"
    ELIGIBLE = "ELIGIBLE"
    TEST_BOOKED = "TEST_BOOKED"
    PASSED = "PASSED"
    FAILED = "FAILED"
    EXPIRED = "EXPIRED"


session_status_enum = Enum(SessionStatus, name="session_status")


class Lesson(Base):
    """Time, vehicle and instructor live on the reservation."""

    __tablename__ = "lessons"
    __table_args__ = (
        CheckConstraint(
            "lesson_type = 'TRIAL' OR enrollment_id IS NOT NULL",
            name="only_trial_without_enrollment",
        ),
        CheckConstraint(
            "(status = 'CANCELLED') = (cancelled_at IS NOT NULL)",
            name="cancellation_recorded",
        ),
        # Both columns, so a lesson cannot use up another learner's quota.
        ForeignKeyConstraint(
            ["enrollment_id", "learner_id"],
            ["enrollments.id", "enrollments.learner_id"],
        ),
    )

    id: Mapped[UuidPk]
    reservation_id: Mapped[UUID] = mapped_column(
        ForeignKey("reservations.id"), unique=True
    )
    learner_id: Mapped[UUID] = mapped_column(ForeignKey("learners.id"), index=True)
    enrollment_id: Mapped[UUID | None] = mapped_column(index=True)
    lesson_type: Mapped[LessonType] = mapped_column(
        Enum(LessonType, name="lesson_type")
    )
    status: Mapped[SessionStatus] = mapped_column(
        session_status_enum, server_default="BOOKED"
    )
    cancelled_at: Mapped[datetime | None]
    # NULL when the system cancelled, not a person.
    cancelled_by_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    cancellation_reason: Mapped[str | None] = mapped_column(Text)
    quota_deducted: Mapped[bool] = mapped_column(server_default=text("false"))
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class LessonScorecard(Base):
    __tablename__ = "lesson_scorecards"

    id: Mapped[UuidPk]
    lesson_id: Mapped[UUID] = mapped_column(ForeignKey("lessons.id"), unique=True)
    skill_ratings: Mapped[dict[str, Any]] = mapped_column(
        JSONB, server_default=text("'{}'::jsonb")
    )
    public_note: Mapped[str | None] = mapped_column(Text)
    # Staff only: never return this to learners or parents, or send it to n8n.
    internal_note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class SimulatorSession(Base):
    __tablename__ = "simulator_sessions"

    id: Mapped[UuidPk]
    reservation_id: Mapped[UUID] = mapped_column(
        ForeignKey("reservations.id"), unique=True
    )
    enrollment_id: Mapped[UUID] = mapped_column(
        ForeignKey("enrollments.id"), index=True
    )
    status: Mapped[SessionStatus] = mapped_column(
        session_status_enum, server_default="BOOKED"
    )
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class MockTestAttempt(Base):
    __tablename__ = "mock_test_attempts"
    __table_args__ = (
        CheckConstraint(
            "total_questions > 0 AND correct_answers BETWEEN 0 AND total_questions",
            name="score_in_range",
        ),
    )

    id: Mapped[UuidPk]
    learner_id: Mapped[UUID] = mapped_column(ForeignKey("learners.id"), index=True)
    correct_answers: Mapped[int]
    total_questions: Mapped[int]
    # Stored, so changing the pass mark later does not rewrite old results.
    passed: Mapped[bool]
    attempted_at: Mapped[datetime] = mapped_column(server_default=func.now())


class RtoCase(Base):
    __tablename__ = "rto_cases"
    __table_args__ = (
        CheckConstraint(
            "num_nonnulls(ll_issue_date, ll_eligibility_date, ll_expiry_date)"
            " IN (0, 3)",
            name="ll_dates_together",
        ),
        CheckConstraint(
            "ll_issue_date < ll_eligibility_date"
            " AND ll_eligibility_date < ll_expiry_date",
            name="ll_dates_in_order",
        ),
        CheckConstraint(
            "status = 'DOCUMENTS_PENDING' OR ll_issue_date IS NOT NULL",
            name="ll_issued",
        ),
        CheckConstraint(
            "status <> 'TEST_BOOKED' OR num_nonnulls("
            "rto_duty_reservation_id, assigned_practice_vehicle_id) = 2",
            name="test_has_slot_and_car",
        ),
    )

    id: Mapped[UuidPk]
    enrollment_id: Mapped[UUID] = mapped_column(
        ForeignKey("enrollments.id"), unique=True
    )
    status: Mapped[RtoStatus] = mapped_column(
        Enum(RtoStatus, name="rto_status"), server_default="DOCUMENTS_PENDING"
    )
    ll_issue_date: Mapped[date | None]
    ll_eligibility_date: Mapped[date | None]
    ll_expiry_date: Mapped[date | None] = mapped_column(index=True)
    ll_verified_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    # Not unique: one RTO trip can take several candidates.
    rto_duty_reservation_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("reservations.id"), index=True
    )
    # The car the learner practised in; book the RTO duty with this one.
    assigned_practice_vehicle_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("vehicles.id")
    )
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class ProofPhase(StrEnum):
    START = "START"
    END = "END"


class LessonProof(Base):
    """One row per phase. A new code replaces the last; a verified row never changes."""

    __tablename__ = "lesson_proofs"
    __table_args__ = (
        UniqueConstraint("lesson_id", "phase"),
        CheckConstraint(
            "(verified_at IS NULL) = (verified_by_user_id IS NULL)",
            name="verification_recorded",
        ),
        CheckConstraint(
            "num_nonnulls(code_hash, expires_at) = 2"
            " OR (exception_reason IS NOT NULL AND verified_at IS NOT NULL)",
            name="code_or_exception",
        ),
        CheckConstraint("attempts >= 0 AND odometer_km >= 0", name="non_negative"),
    )

    id: Mapped[UuidPk]
    lesson_id: Mapped[UUID] = mapped_column(ForeignKey("lessons.id"))
    phase: Mapped[ProofPhase] = mapped_column(Enum(ProofPhase, name="proof_phase"))
    code_hash: Mapped[str | None] = mapped_column(String(64))
    expires_at: Mapped[datetime | None]
    attempts: Mapped[int] = mapped_column(server_default=text("0"))
    verified_at: Mapped[datetime | None]
    # The instructor who entered the code, or the officer who made the exception.
    verified_by_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    exception_reason: Mapped[str | None] = mapped_column(Text)
    odometer_km: Mapped[int | None]
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class ReadinessWeights(Base):
    """Never edited: a change adds a version, so old scores stay explainable."""

    __tablename__ = "readiness_weights"
    __table_args__ = (
        CheckConstraint(
            "mock_tests >= 0 AND simulator >= 0 AND attendance >= 0 AND skills >= 0"
            " AND mock_tests + simulator + attendance + skills = 100",
            name="sum_to_100",
        ),
        # Packages without simulator sessions need another input to score.
        CheckConstraint("simulator < 100", name="not_simulator_only"),
    )

    version: Mapped[int] = mapped_column(Identity(), primary_key=True)
    mock_tests: Mapped[int]
    simulator: Mapped[int]
    attendance: Mapped[int]
    skills: Mapped[int]
    # NULL for the first version, which the migration adds.
    created_by_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[CreatedAt]


class ReadinessFlag(StrEnum):
    BELOW_THRESHOLD = "BELOW_THRESHOLD"
    MISSING_INPUTS = "MISSING_INPUTS"


class ReadinessScore(Base):
    """Advisory only. One row per calculation."""

    __tablename__ = "readiness_scores"
    __table_args__ = (
        CheckConstraint("score BETWEEN 0 AND 100", name="score_in_range"),
        CheckConstraint(
            "(score IS NULL) = (jsonb_array_length(missing_inputs) > 0)",
            name="no_score_when_inputs_missing",
        ),
        Index(None, "enrollment_id", "computed_at"),
    )

    id: Mapped[UuidPk]
    enrollment_id: Mapped[UUID] = mapped_column(ForeignKey("enrollments.id"))
    score: Mapped[Decimal | None] = mapped_column(Numeric(4, 1))
    weights_version: Mapped[int] = mapped_column(
        ForeignKey("readiness_weights.version")
    )
    # Version of the formula in services/readiness.py.
    score_version: Mapped[int]
    # {input: {value, as_of, count}}; as_of is how fresh the input is.
    inputs: Mapped[dict[str, Any]] = mapped_column(JSONB)
    missing_inputs: Mapped[list[str]] = mapped_column(JSONB)
    test_at: Mapped[datetime | None]
    flag: Mapped[ReadinessFlag | None] = mapped_column(
        Enum(ReadinessFlag, name="readiness_flag")
    )
    computed_at: Mapped[datetime]


class CourseSignOff(Base):
    __tablename__ = "course_sign_offs"

    id: Mapped[UuidPk]
    enrollment_id: Mapped[UUID] = mapped_column(
        ForeignKey("enrollments.id"), unique=True
    )
    instructor_id: Mapped[UUID] = mapped_column(ForeignKey("instructors.id"))
    # Shown on the public passport.
    public_note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[CreatedAt]


class DrivingPassport(Base):
    """A public link. The token is only ever shown once, to the learner."""

    __tablename__ = "driving_passports"
    __table_args__ = (
        CheckConstraint("expires_at > consented_at", name="expires_after_consent"),
    )

    id: Mapped[UuidPk]
    enrollment_id: Mapped[UUID] = mapped_column(
        ForeignKey("enrollments.id"), index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    consented_at: Mapped[datetime]
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]
