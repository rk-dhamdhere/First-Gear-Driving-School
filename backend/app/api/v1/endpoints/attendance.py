"""Attendance for every kind of training, and the results of simulator sessions."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import (
    STAFF,
    get_current_user,
    learner_access,
    require_roles,
    visible_learners,
)
from app.models import (
    Enrollment,
    Learner,
    Lesson,
    Reservation,
    SimulatorResult,
    SimulatorSession,
    TrainingAttendance,
    User,
)
from app.models.identity import UserRole
from app.models.training import AttendanceStatus, AttendanceType, SessionStatus
from app.schemas.training import (
    AttendanceCreate,
    AttendanceOut,
    SimulatorResultIn,
    SimulatorResultOut,
)
from app.services.automation import SCHOOL_TIMEZONE, slot_text
from app.services.events import record, tell
from app.services.training_progress import instructor_for_lesson

router = APIRouter(tags=["training"])

TEACHERS = (*STAFF, UserRole.INSTRUCTOR)
WHAT = {
    AttendanceType.LESSON: "driving lesson",
    AttendanceType.SIMULATOR: "simulator session",
    AttendanceType.THEORY_CLASS: "theory class",
}


def _visible(db: Session, user: User, learner_id: UUID) -> Learner:
    learner = db.scalar(visible_learners(user).where(Learner.id == learner_id))
    if learner is None:
        raise AppException(403, "You do not have access to this learner.")
    return learner


def _training(
    db: Session, user: User, booking_id: UUID
) -> tuple[AttendanceType, Lesson | SimulatorSession, UUID]:
    lesson = db.scalar(select(Lesson).where(Lesson.reservation_id == booking_id))
    if lesson is not None:
        if user.role == UserRole.INSTRUCTOR:
            instructor_for_lesson(db, user, lesson)
        return AttendanceType.LESSON, lesson, lesson.learner_id
    session, learner_id = _simulator_session(db, booking_id)
    return AttendanceType.SIMULATOR, session, learner_id


def _simulator_session(
    db: Session, booking_id: UUID
) -> tuple[SimulatorSession, UUID]:
    session = db.scalar(
        select(SimulatorSession).where(SimulatorSession.reservation_id == booking_id)
    )
    if session is None:
        raise AppException(404, "Training session not found.")
    return session, db.get_one(Enrollment, session.enrollment_id).learner_id


def _update_session(
    db: Session, training: Lesson | SimulatorSession, status: AttendanceStatus
) -> datetime:
    """The session follows the register. Returns its start."""
    reservation = db.get(Reservation, training.reservation_id, with_for_update=True)
    db.refresh(training)
    if not reservation.is_active:
        raise AppException(409, "This booking is cancelled.")
    if datetime.now(UTC) < reservation.start_at:
        raise AppException(409, "This session has not started yet.")
    if status == AttendanceStatus.ABSENT:
        if training.status not in (SessionStatus.BOOKED, SessionStatus.NO_SHOW):
            raise AppException(409, f"This session is already {training.status}.")
        training.status = SessionStatus.NO_SHOW
    elif training.status == SessionStatus.NO_SHOW:
        training.status = SessionStatus.BOOKED
    return reservation.start_at


@router.post(
    "/training/attendance",
    status_code=201,
    summary="Mark attendance. Marking again corrects it",
)
def mark_attendance(
    body: AttendanceCreate,
    user: User = Depends(require_roles(*TEACHERS)),
    db: Session = Depends(get_db),
) -> AttendanceOut:
    """An absence from a lesson uses up that lesson, like a late cancellation."""
    kind, training, learner_id = AttendanceType.THEORY_CLASS, None, body.learner_id
    if body.booking_id is not None:
        kind, training, learner_id = _training(db, user, body.booking_id)
    learner = _visible(db, user, learner_id)
    # Learner first, then the reservation: the same lock order as booking.
    db.refresh(learner, with_for_update=True)
    if training is not None:
        start_at = _update_session(db, training, body.status)
        day, when = start_at.astimezone(SCHOOL_TIMEZONE).date(), slot_text(start_at)
        same = TrainingAttendance.reservation_id == body.booking_id
    else:
        day = body.session_date
        if day > datetime.now(SCHOOL_TIMEZONE).date():
            raise AppException(409, "This class has not taken place yet.")
        when = f"{day:%d %b %Y}"
        same = (
            (TrainingAttendance.learner_id == learner.id)
            & (TrainingAttendance.session_date == day)
            & TrainingAttendance.reservation_id.is_(None)
        )
    row = db.scalar(select(TrainingAttendance).where(same))
    was = row.status if row else None
    if row is None:
        row = TrainingAttendance(
            learner_id=learner.id,
            session_type=kind,
            reservation_id=body.booking_id,
            session_date=day,
        )
        db.add(row)
    row.status, row.reason, row.marked_by_user_id = body.status, body.reason, user.id
    db.flush()
    audit_id = record(
        db,
        user,
        "attendance.marked",
        row,
        {"session_type": kind, "from": was, "to": body.status},
    )
    if body.status == AttendanceStatus.ABSENT and was != body.status:
        tell(db, audit_id, learner, "attendance_absent", what=WHAT[kind], start=when)
    db.commit()
    return row


@router.get("/learners/{learner_id}/attendance", summary="Attendance, newest first")
def list_attendance(
    learner: Learner = Depends(learner_access(*UserRole)),
    db: Session = Depends(get_db),
) -> list[AttendanceOut]:
    return db.scalars(
        select(TrainingAttendance)
        .where(TrainingAttendance.learner_id == learner.id)
        .order_by(
            TrainingAttendance.session_date.desc(), TrainingAttendance.created_at.desc()
        )
        .limit(200)
    ).all()


def _saved_result(db: Session, session: SimulatorSession) -> SimulatorResult | None:
    return db.scalar(
        select(SimulatorResult).where(
            SimulatorResult.simulator_session_id == session.id
        )
    )


@router.post(
    "/simulator/bookings/{booking_id}/results",
    status_code=201,
    summary="Save exercise scores. Saving again replaces them",
)
def save_simulator_result(
    booking_id: UUID,
    body: SimulatorResultIn,
    user: User = Depends(require_roles(*TEACHERS)),
    db: Session = Depends(get_db),
) -> SimulatorResultOut:
    session, learner_id = _simulator_session(db, booking_id)
    learner = _visible(db, user, learner_id)
    db.refresh(session, with_for_update=True)
    if session.status not in (SessionStatus.IN_PROGRESS, SessionStatus.COMPLETED):
        raise AppException(409, "Start this session before you save its results.")
    result = _saved_result(db, session)
    is_new = result is None
    if is_new:
        result = SimulatorResult(simulator_session_id=session.id)
        db.add(result)
    result.scores, result.feedback = body.scores, body.feedback
    result.recorded_by_user_id = user.id
    db.flush()
    audit_id = record(
        db, user, "simulator_result.saved", result, {"scores": body.scores}
    )
    if is_new:
        score = f"{result.average_score:g}"
        tell(db, audit_id, learner, "simulator_result", score=score)
    db.commit()
    return result


@router.get("/simulator/bookings/{booking_id}/results", summary="Exercise scores")
def get_simulator_result(
    booking_id: UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SimulatorResultOut:
    session, learner_id = _simulator_session(db, booking_id)
    _visible(db, user, learner_id)
    result = _saved_result(db, session)
    if result is None:
        raise AppException(404, "No results are saved for this session yet.")
    return result
