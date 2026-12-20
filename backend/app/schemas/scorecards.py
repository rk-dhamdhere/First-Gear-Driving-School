from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

from app.models.training import LessonType
from app.schemas.common import OrmModel

# Lower case, so "Parking" and "parking" stay one skill across lessons.
Skill = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, min_length=1, max_length=50),
]
Rating = Annotated[int, Field(ge=1, le=5)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]


class ScorecardIn(BaseModel):
    """The whole scorecard: saving again replaces the earlier one."""

    skill_ratings: dict[Skill, Rating] = Field(min_length=1, max_length=20)
    # Sent to the learner after the lesson.
    public_note: Note | None = None
    # For staff and instructors only.
    internal_note: Note | None = None


class ScorecardOut(BaseModel):
    """`internal_note` is left out entirely for learners and parents."""

    lesson_id: UUID
    lesson_type: LessonType
    start_at: datetime
    skill_ratings: dict[str, int]
    public_note: str | None
    internal_note: str | None = None
    updated_at: datetime


class AssessmentIn(BaseModel):
    lesson_id: UUID
    skill_ratings: dict[Skill, Rating] = Field(min_length=1, max_length=20)
    public_note: Note | None = None
    internal_note: Note | None = None


class SessionReportIn(BaseModel):
    skill_ratings: dict[Skill, Rating] = Field(min_length=1, max_length=20)
    session_summary: Note
    mistakes_observed: Note | None = None
    safety_concerns: Note | None = None
    recommended_improvements: Note | None = None
    suggested_next_lesson: Note | None = None


class SessionReportOut(OrmModel):
    id: UUID
    lesson_id: UUID
    skill_ratings: dict[str, int]
    public_note: str | None
    internal_note: str | None = None
    updated_at: datetime
