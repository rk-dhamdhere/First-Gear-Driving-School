"""Advisory RTO test-readiness score. Staff make the decision, not this number.

Each input is a percentage, and the score is their weighted average. If an input has
no data there is no score: the missing inputs are listed instead.
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models import (
    AuditEvent,
    Enrollment,
    Learner,
    Lesson,
    LessonScorecard,
    MockTestAttempt,
    ReadinessScore,
    ReadinessWeights,
    Reservation,
    RtoCase,
    SimulatorSession,
    User,
)
from app.models.training import ReadinessFlag, RtoStatus, SessionStatus

# Raise this whenever the calculation below changes.
SCORE_VERSION = 1
PASS_SCORE = 75
FLAG_WINDOW = timedelta(days=10)
# Recent results only, so early mistakes do not hold a learner back.
RECENT = 3
# Instructors rate each skill from 1 to 5.
TOP_RATING = 5


def _input(value: float, as_of: datetime, count: int) -> dict[str, Any]:
    return {
        "value": round(value, 1),
        "as_of": as_of.astimezone(UTC).isoformat(),
        "count": count,
    }


def _mock_tests(db: Session, enrollment: Enrollment) -> dict[str, Any] | None:
    attempts = db.scalars(
        select(MockTestAttempt)
        .where(MockTestAttempt.learner_id == enrollment.learner_id)
        .order_by(MockTestAttempt.attempted_at.desc())
        .limit(RECENT)
    ).all()
    if not attempts:
        return None
    total = sum(a.correct_answers / a.total_questions for a in attempts)
    return _input(
        100 * total / len(attempts), attempts[0].attempted_at, len(attempts)
    )


def _simulator(db: Session, enrollment: Enrollment) -> dict[str, Any] | None:
    count, last = db.execute(
        select(func.count(), func.max(Reservation.end_at))
        .select_from(SimulatorSession)
        .join(Reservation, Reservation.id == SimulatorSession.reservation_id)
        .where(
            SimulatorSession.enrollment_id == enrollment.id,
            SimulatorSession.status == SessionStatus.COMPLETED,
        )
    ).one()
    if not count:
        return None
    # The quota is 4 on the car packages.
    return _input(100 * min(count / enrollment.simulator_quota, 1), last, count)


def _attendance(db: Session, enrollment: Enrollment) -> dict[str, Any] | None:
    attended = Lesson.status == SessionStatus.COMPLETED
    completed, count, last = db.execute(
        select(
            func.count().filter(attended), func.count(), func.max(Reservation.end_at)
        )
        .select_from(Lesson)
        .join(Reservation, Reservation.id == Lesson.reservation_id)
        .where(
            Lesson.enrollment_id == enrollment.id,
            # A late cancellation that cost a lesson counts as missed.
            attended | (Lesson.status == SessionStatus.NO_SHOW) | Lesson.quota_deducted,
        )
    ).one()
    return _input(100 * completed / count, last, count) if count else None


def _skills(db: Session, enrollment: Enrollment) -> dict[str, Any] | None:
    rows = db.execute(
        select(LessonScorecard.skill_ratings, LessonScorecard.updated_at)
        .join(Lesson, Lesson.id == LessonScorecard.lesson_id)
        .where(Lesson.enrollment_id == enrollment.id)
        .order_by(LessonScorecard.updated_at.desc())
    )
    ratings: list[float] = []
    as_of: datetime | None = None
    cards = 0
    for skills, updated_at in rows:
        # The column is free-form JSON, so skip anything that is not a rating.
        valid = [
            value
            for value in skills.values()
            if type(value) in (int, float) and 1 <= value <= TOP_RATING
        ]
        if valid:
            ratings += valid
            as_of = as_of or updated_at
            cards += 1
        if cards == RECENT:
            break
    if as_of is None:
        return None
    return _input(100 * sum(ratings) / len(ratings) / TOP_RATING, as_of, cards)


INPUTS = {
    "mock_tests": _mock_tests,
    "simulator": _simulator,
    "attendance": _attendance,
    "skills": _skills,
}


def current_weights(db: Session) -> ReadinessWeights:
    return db.scalars(
        select(ReadinessWeights).order_by(ReadinessWeights.version.desc()).limit(1)
    ).one()


def set_weights(db: Session, user: User, weights: dict[str, int]) -> ReadinessWeights:
    row = ReadinessWeights(**weights, created_by_user_id=user.id)
    db.add(row)
    db.flush()
    db.add(
        AuditEvent(
            actor_user_id=user.id,
            action="readiness_weights.changed",
            entity_type="user",
            entity_id=user.id,
            details={"version": row.version, **weights},
        )
    )
    return row


def flag_for(
    score: Decimal | None, test_at: datetime | None, now: datetime
) -> ReadinessFlag | None:
    if test_at is None or not now <= test_at <= now + FLAG_WINDOW:
        return None
    if score is None:
        return ReadinessFlag.MISSING_INPUTS
    return ReadinessFlag.BELOW_THRESHOLD if score < PASS_SCORE else None


def calculate(
    db: Session, enrollment: Enrollment, now: datetime | None = None
) -> ReadinessScore:
    """Not saved: the caller adds it to the session to keep it."""
    now = now or datetime.now(UTC)
    weights = current_weights(db)
    used = {name: getattr(weights, name) for name in INPUTS if getattr(weights, name)}
    if enrollment.simulator_quota == 0:
        # Not part of this package, so it is left out rather than missing.
        used.pop("simulator", None)
    found = {name: INPUTS[name](db, enrollment) for name in used}
    missing = [name for name, value in found.items() if value is None]
    inputs = {name: value for name, value in found.items() if value is not None}
    score = None
    if not missing:
        total = sum(inputs[name]["value"] * weight for name, weight in used.items())
        score = Decimal(str(round(total / sum(used.values()), 1)))
    test_at = db.scalar(
        select(Reservation.start_at)
        .join(RtoCase, RtoCase.rto_duty_reservation_id == Reservation.id)
        .where(
            RtoCase.enrollment_id == enrollment.id,
            RtoCase.status == RtoStatus.TEST_BOOKED,
            Reservation.is_active,
        )
    )
    return ReadinessScore(
        enrollment_id=enrollment.id,
        score=score,
        weights_version=weights.version,
        score_version=SCORE_VERSION,
        inputs=inputs,
        missing_inputs=missing,
        test_at=test_at,
        flag=flag_for(score, test_at, now),
        computed_at=now,
    )


def save_score(
    db: Session, enrollment_id: UUID, now: datetime | None = None
) -> ReadinessScore:
    enrollment = db.get(Enrollment, enrollment_id)
    if enrollment is None:
        raise AppException(404, "Enrollment not found.")
    score = calculate(db, enrollment, now)
    db.add(score)
    db.flush()
    return score


def at_risk(
    db: Session, now: datetime | None = None
) -> list[tuple[Learner, ReadinessScore]]:
    """Worked out fresh, so nobody is missed because their saved score is old."""
    now = now or datetime.now(UTC)
    rows = db.execute(
        select(Learner, Enrollment)
        .join(Enrollment, Enrollment.learner_id == Learner.id)
        .join(RtoCase, RtoCase.enrollment_id == Enrollment.id)
        .join(Reservation, Reservation.id == RtoCase.rto_duty_reservation_id)
        .where(
            RtoCase.status == RtoStatus.TEST_BOOKED,
            Reservation.is_active,
            Reservation.start_at.between(now, now + FLAG_WINDOW),
        )
        .order_by(Reservation.start_at)
    ).all()
    scores = [(learner, calculate(db, enrollment, now)) for learner, enrollment in rows]
    return [(learner, score) for learner, score in scores if score.flag]
