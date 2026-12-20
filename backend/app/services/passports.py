"""Digital driving passport: a public, read-only summary the learner chooses to share."""

import hashlib
from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session, aliased

from app.core.exceptions import AppException
from app.models import (
    AuditEvent,
    CourseSignOff,
    DrivingPassport,
    Enrollment,
    Instructor,
    Learner,
    Lesson,
    LessonProof,
    MockTestAttempt,
    Package,
    Reservation,
    SimulatorSession,
    User,
)
from app.models.identity import UserRole
from app.models.training import ProofPhase, SessionStatus
from app.schemas.differentiators import (
    MockTestResult,
    PassportSummary,
    SignOffSummary,
)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _audit(db: Session, user: User, action: str, enrollment_id: UUID) -> None:
    db.add(
        AuditEvent(
            actor_user_id=user.id,
            action=action,
            entity_type="enrollment",
            entity_id=enrollment_id,
        )
    )


def sign_off(
    db: Session, user: User, enrollment_id: UUID, public_note: str | None
) -> CourseSignOff:
    """Only an instructor who taught this course can sign it off, and only once."""
    instructor_id = db.scalar(
        select(Instructor.id)
        .join(Reservation, Reservation.instructor_id == Instructor.id)
        .join(Lesson, Lesson.reservation_id == Reservation.id)
        .where(
            Instructor.user_id == user.id,
            Lesson.enrollment_id == enrollment_id,
            Lesson.status == SessionStatus.COMPLETED,
        )
        .limit(1)
    )
    if instructor_id is None:
        raise AppException(404, "You have no completed lesson on this course.")
    # Locked, so two sign-offs at once cannot both pass the check.
    db.get_one(Enrollment, enrollment_id, with_for_update=True)
    if db.scalar(
        select(CourseSignOff.id).where(CourseSignOff.enrollment_id == enrollment_id)
    ):
        raise AppException(409, "This course is already signed off.")
    row = CourseSignOff(
        enrollment_id=enrollment_id,
        instructor_id=instructor_id,
        public_note=public_note,
    )
    db.add(row)
    _audit(db, user, "enrollment.signed_off", enrollment_id)
    db.flush()
    return row


def create_passport(
    db: Session,
    user: User,
    enrollment_id: UUID,
    expires_in_days: int,
    now: datetime | None = None,
) -> tuple[DrivingPassport, str]:
    """Returns the token too; only its hash is kept."""
    now = now or datetime.now(UTC)
    if not db.scalar(
        select(Enrollment.id)
        .join(Learner, Learner.id == Enrollment.learner_id)
        .where(Enrollment.id == enrollment_id, Learner.user_id == user.id)
    ):
        raise AppException(404, "Enrollment not found.")
    if not db.scalar(
        select(CourseSignOff.id).where(CourseSignOff.enrollment_id == enrollment_id)
    ):
        raise AppException(409, "Your instructor has not signed off this course yet.")
    token = token_urlsafe(32)
    passport = DrivingPassport(
        enrollment_id=enrollment_id,
        token_hash=_hash(token),
        consented_at=now,
        expires_at=now + timedelta(days=expires_in_days),
    )
    db.add(passport)
    _audit(db, user, "passport.shared", enrollment_id)
    db.flush()
    return passport, token


def active_passports(
    db: Session, user: User, enrollment_id: UUID
) -> list[DrivingPassport]:
    """Without the links themselves: only their hashes are kept."""
    return list(
        db.scalars(
            select(DrivingPassport)
            .join(Enrollment, Enrollment.id == DrivingPassport.enrollment_id)
            .join(Learner, Learner.id == Enrollment.learner_id)
            .where(
                Enrollment.id == enrollment_id,
                Learner.user_id == user.id,
                DrivingPassport.revoked_at.is_(None),
                DrivingPassport.expires_at > datetime.now(UTC),
            )
            .order_by(DrivingPassport.created_at.desc())
        )
    )


def revoke_passport(db: Session, user: User, passport_id: UUID) -> None:
    passport = db.get(DrivingPassport, passport_id, with_for_update=True)
    if passport is None or (
        user.role not in (UserRole.OWNER, UserRole.OFFICER)
        and not db.scalar(
            select(Learner.id)
            .join(Enrollment, Enrollment.learner_id == Learner.id)
            .where(Enrollment.id == passport.enrollment_id, Learner.user_id == user.id)
        )
    ):
        raise AppException(404, "Passport not found.")
    if passport.revoked_at is None:
        passport.revoked_at = datetime.now(UTC)
        _audit(db, user, "passport.revoked", passport.enrollment_id)
        db.flush()


def _hours(value: timedelta | None) -> float:
    return round((value or timedelta()).total_seconds() / 3600, 1)


def view_passport(
    db: Session, token: str, now: datetime | None = None
) -> PassportSummary:
    now = now or datetime.now(UTC)
    row = db.execute(
        select(
            DrivingPassport,
            Enrollment,
            Learner.full_name,
            Package.name,
            CourseSignOff,
            User.full_name,
        )
        .join(Enrollment, Enrollment.id == DrivingPassport.enrollment_id)
        .join(Learner, Learner.id == Enrollment.learner_id)
        .join(Package, Package.id == Enrollment.package_id)
        .join(CourseSignOff, CourseSignOff.enrollment_id == Enrollment.id)
        .join(Instructor, Instructor.id == CourseSignOff.instructor_id)
        .join(User, User.id == Instructor.user_id)
        .where(
            DrivingPassport.token_hash == _hash(token),
            DrivingPassport.revoked_at.is_(None),
            DrivingPassport.expires_at > now,
        )
    ).one_or_none()
    if row is None:
        # One answer for unknown, expired and revoked links.
        raise AppException(404, "This link is not valid or has expired.")
    passport, enrollment, learner_name, package_name, signed, instructor_name = row

    booked_time = func.sum(Reservation.end_at - Reservation.start_at)
    driven = db.scalar(
        select(booked_time)
        .join(Lesson, Lesson.reservation_id == Reservation.id)
        .where(
            Lesson.enrollment_id == enrollment.id,
            Lesson.status == SessionStatus.COMPLETED,
        )
    )
    simulated = db.scalar(
        select(booked_time)
        .join(SimulatorSession, SimulatorSession.reservation_id == Reservation.id)
        .where(
            SimulatorSession.enrollment_id == enrollment.id,
            SimulatorSession.status == SessionStatus.COMPLETED,
        )
    )
    start, end = aliased(LessonProof), aliased(LessonProof)
    # From odometer readings, never from simulated GPS. NULL when there are none.
    km = db.scalar(
        select(func.sum(end.odometer_km - start.odometer_km))
        .select_from(Lesson)
        .join(start, (start.lesson_id == Lesson.id) & (start.phase == ProofPhase.START))
        .join(end, (end.lesson_id == Lesson.id) & (end.phase == ProofPhase.END))
        .where(
            Lesson.enrollment_id == enrollment.id,
            Lesson.status == SessionStatus.COMPLETED,
        )
    )
    tests = db.scalars(
        select(MockTestAttempt)
        .where(MockTestAttempt.learner_id == enrollment.learner_id)
        .order_by(MockTestAttempt.attempted_at)
    )
    return PassportSummary(
        learner_name=learner_name,
        package_name=package_name,
        hours_driven=_hours(driven),
        km_logged=km,
        simulator_hours=_hours(simulated),
        mock_tests=[MockTestResult.model_validate(test) for test in tests],
        sign_off=SignOffSummary(
            instructor_name=instructor_name,
            public_note=signed.public_note,
            signed_at=signed.created_at,
        ),
        expires_at=passport.expires_at,
    )
