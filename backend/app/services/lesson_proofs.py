"""Evidence that learner and instructor met: one shows a code, the other enters it."""

import hashlib
import hmac
from datetime import UTC, datetime, timedelta
from secrets import randbelow
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException
from app.models import (
    AuditEvent,
    Instructor,
    Learner,
    Lesson,
    LessonProof,
    Reservation,
    User,
)
from app.models.training import ProofPhase, SessionStatus

CODE_LIFETIME = timedelta(minutes=5)
MAX_ATTEMPTS = 5
EARLY_START = timedelta(minutes=15)
# The status a lesson needs before each phase, and the one it gets after.
TRANSITIONS = {
    ProofPhase.START: (SessionStatus.BOOKED, SessionStatus.IN_PROGRESS),
    ProofPhase.END: (SessionStatus.IN_PROGRESS, SessionStatus.COMPLETED),
}


def _hash(lesson_id: UUID, phase: ProofPhase, code: str) -> str:
    """Keyed, because a plain hash of 4 digits is undone in an instant."""
    message = f"lesson-proof:{lesson_id}:{phase}:{code}"
    return hmac.new(
        settings.jwt_secret.encode(), message.encode(), hashlib.sha256
    ).hexdigest()


def _lock_lesson(db: Session, lesson_id: UUID) -> tuple[Lesson, Reservation]:
    """Locks the booking, so a lesson cannot start twice or while it is cancelled."""
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise AppException(404, "Lesson not found.")
    reservation = db.get_one(
        Reservation, lesson.reservation_id, with_for_update=True, populate_existing=True
    )
    db.refresh(lesson)
    return lesson, reservation


def _check_phase(
    lesson: Lesson, reservation: Reservation, phase: ProofPhase, now: datetime
) -> None:
    if not reservation.is_active or lesson.status != TRANSITIONS[phase][0]:
        raise AppException(
            409, f"Cannot record the {phase.lower()}: the lesson is {lesson.status}."
        )
    if phase == ProofPhase.START and now < reservation.start_at - EARLY_START:
        raise AppException(409, "It is too early to start this lesson.")


def _proof(db: Session, lesson_id: UUID, phase: ProofPhase) -> LessonProof | None:
    return db.scalar(
        select(LessonProof)
        .where(LessonProof.lesson_id == lesson_id, LessonProof.phase == phase)
        .execution_options(populate_existing=True)
    )


def issue_code(
    db: Session,
    user: User,
    lesson_id: UUID,
    phase: ProofPhase,
    now: datetime | None = None,
) -> tuple[str, datetime]:
    """Only the learner gets a code, so an instructor cannot confirm a lesson alone."""
    now = now or datetime.now(UTC)
    lesson, reservation = _lock_lesson(db, lesson_id)
    if db.get_one(Learner, lesson.learner_id).user_id != user.id:
        raise AppException(404, "Lesson not found.")
    _check_phase(lesson, reservation, phase, now)
    if phase == ProofPhase.START and now >= reservation.end_at:
        raise AppException(409, "This lesson is over. Ask the office to record it.")

    code = f"{randbelow(10_000):04}"
    proof = _proof(db, lesson_id, phase)
    if proof is None:
        proof = LessonProof(lesson_id=lesson_id, phase=phase)
        db.add(proof)
    proof.code_hash = _hash(lesson_id, phase, code)
    proof.expires_at = now + CODE_LIFETIME
    proof.attempts = 0
    db.flush()
    return code, proof.expires_at


def verify_code(
    db: Session,
    user: User,
    lesson_id: UUID,
    phase: ProofPhase,
    code: str,
    odometer_km: int | None = None,
    now: datetime | None = None,
) -> Lesson:
    now = now or datetime.now(UTC)
    lesson, reservation = _lock_lesson(db, lesson_id)
    if db.get_one(Instructor, reservation.instructor_id).user_id != user.id:
        raise AppException(404, "Lesson not found.")
    _check_phase(lesson, reservation, phase, now)
    proof = _proof(db, lesson_id, phase)
    if proof is None or proof.verified_at is not None:
        raise AppException(409, "Ask the learner to open a new code.")
    if now >= proof.expires_at:
        raise AppException(410, "This code has expired. Ask the learner for a new one.")
    if proof.attempts >= MAX_ATTEMPTS:
        raise AppException(429, "Too many wrong codes. Ask the learner for a new one.")
    if not hmac.compare_digest(proof.code_hash, _hash(lesson_id, phase, code)):
        proof.attempts += 1
        # Committed here: the error would roll the count back.
        db.commit()
        raise AppException(400, "Wrong code.")
    _complete(db, user, lesson, proof, odometer_km, now, "lesson.proof_verified")
    return lesson


def make_exception(
    db: Session,
    user: User,
    lesson_id: UUID,
    phase: ProofPhase,
    reason: str,
    odometer_km: int | None = None,
    now: datetime | None = None,
) -> Lesson:
    """For a flat phone or a learner without a login. The audit row says who and why."""
    now = now or datetime.now(UTC)
    lesson, reservation = _lock_lesson(db, lesson_id)
    _check_phase(lesson, reservation, phase, now)
    proof = _proof(db, lesson_id, phase)
    if proof is None:
        proof = LessonProof(lesson_id=lesson_id, phase=phase)
        db.add(proof)
    proof.exception_reason = reason
    _complete(
        db, user, lesson, proof, odometer_km, now, "lesson.proof_exception", reason
    )
    return lesson


def _complete(
    db: Session,
    user: User,
    lesson: Lesson,
    proof: LessonProof,
    odometer_km: int | None,
    now: datetime,
    action: str,
    reason: str | None = None,
) -> None:
    if proof.phase == ProofPhase.END and odometer_km is not None:
        start = _proof(db, lesson.id, ProofPhase.START)
        if start and start.odometer_km is not None and odometer_km < start.odometer_km:
            raise AppException(
                422, f"The odometer read {start.odometer_km} km at the start."
            )
    proof.verified_at = now
    proof.verified_by_user_id = user.id
    proof.odometer_km = odometer_km
    lesson.status = TRANSITIONS[proof.phase][1]
    db.add(
        AuditEvent(
            actor_user_id=user.id,
            action=action,
            entity_type="lesson",
            entity_id=lesson.id,
            details={
                "phase": proof.phase,
                "odometer_km": odometer_km,
                **({"reason": reason} if reason else {}),
            },
        )
    )
    db.flush()
