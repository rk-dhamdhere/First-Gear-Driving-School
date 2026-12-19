from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import STAFF, get_current_user, learner_access, require_roles
from app.models import Instructor, Learner, Lesson, LessonScorecard, Reservation, User
from app.models.identity import UserRole
from app.models.training import SessionStatus
from app.schemas.scorecards import ScorecardIn, ScorecardOut
from app.services.events import record

router = APIRouter(tags=["scorecards"])


def _scorecards(with_internal_note: bool) -> Select[Any]:
    """Columns, not the object: for a learner internal_note is never even loaded."""
    columns = [
        LessonScorecard.lesson_id,
        Lesson.lesson_type,
        Reservation.start_at,
        LessonScorecard.skill_ratings,
        LessonScorecard.public_note,
        LessonScorecard.updated_at,
    ]
    if with_internal_note:
        columns.append(LessonScorecard.internal_note)
    return (
        select(*columns)
        .join(Lesson, Lesson.id == LessonScorecard.lesson_id)
        .join(Reservation, Reservation.id == Lesson.reservation_id)
    )


@router.put(
    "/lessons/{lesson_id}/scorecard",
    summary="Rate a lesson you taught",
    response_model=ScorecardOut,
)
def save_scorecard(
    lesson_id: UUID,
    body: ScorecardIn,
    user: User = Depends(require_roles(UserRole.INSTRUCTOR)),
    db: Session = Depends(get_db),
) -> Any:
    # Locked, so a double tap does not create two.
    lesson = db.scalar(
        select(Lesson)
        .join(Reservation, Reservation.id == Lesson.reservation_id)
        .join(Instructor, Instructor.id == Reservation.instructor_id)
        .where(Lesson.id == lesson_id, Instructor.user_id == user.id)
        .with_for_update(of=Lesson)
    )
    if lesson is None:
        # Same answer whether or not the lesson exists.
        raise AppException(403, "You can only rate a lesson you taught.")
    if lesson.status not in (SessionStatus.IN_PROGRESS, SessionStatus.COMPLETED):
        raise AppException(409, f"A lesson cannot be rated while {lesson.status}.")
    scorecard = db.scalar(
        select(LessonScorecard).where(LessonScorecard.lesson_id == lesson.id)
    )
    if scorecard is None:
        scorecard = LessonScorecard(lesson_id=lesson.id)
        db.add(scorecard)
    for field, value in body.model_dump().items():
        setattr(scorecard, field, value)
    db.flush()
    # No notes here: audit rows can never be deleted.
    record(
        db, user, "scorecard.saved", scorecard, {"skill_ratings": body.skill_ratings}
    )
    db.commit()
    return db.execute(
        _scorecards(True).where(LessonScorecard.lesson_id == lesson.id)
    ).one()._asdict()


@router.get(
    "/learners/{learner_id}/scorecards",
    summary="A learner's progress, latest lesson first",
    response_model=list[ScorecardOut],
    response_model_exclude_unset=True,
)
def list_scorecards(
    learner: Learner = Depends(learner_access(*UserRole)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Any:
    may_read_notes = user.role in (*STAFF, UserRole.INSTRUCTOR)
    rows = db.execute(
        _scorecards(may_read_notes)
        .where(Lesson.learner_id == learner.id)
        .order_by(Reservation.start_at.desc())
    )
    return [row._asdict() for row in rows]
