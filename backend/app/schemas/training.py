from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.common import OrmModel


class SkillPerformance(BaseModel):
    skill: str
    average_rating: float
    latest_rating: int
    assessment_count: int


class TrainingAssessmentOut(OrmModel):
    id: UUID
    lesson_id: UUID
    skill_ratings: dict[str, int]
    public_note: str | None
    internal_note: str | None = None
    updated_at: datetime


class ProgressOut(BaseModel):
    learner_id: UUID
    learner_name: str
    enrollment_id: UUID | None
    package_id: UUID | None
    package_name: str | None
    total_allocated_lessons: int
    completed_lessons: int
    remaining_lessons: int
    cancelled_lessons: int
    practical_progress_percentage: float
    theory_progress_percentage: float
    simulator_progress_percentage: float
    skill_performance: list[SkillPerformance]
    recent_assessments: list[TrainingAssessmentOut]
    weak_skills: list[str]
    upcoming_requirements: list[str]
    readiness_status: Literal[
        "NOT_STARTED", "IN_PROGRESS", "NEEDS_PRACTICE", "READY_FOR_REVIEW", "READY"
    ]
    readiness_score: float | None
    readiness_missing_inputs: list[str]


class TheoryHistoryOut(BaseModel):
    learner_id: UUID
    attempts: list[dict]
    passed_attempts: int
    failed_attempts: int


class SimulatorProgressOut(BaseModel):
    learner_id: UUID
    enrollment_id: UUID | None
    required_sessions: int
    completed_sessions: int
    remaining_sessions: int
    progress_percentage: float
    average_performance_score: float | None = None
    recent_performance: list[dict] = Field(default_factory=list)


class TrainingHistoryItem(BaseModel):
    lesson_id: UUID
    reservation_id: UUID
    status: str
    start_at: datetime
    end_at: datetime
    skill_ratings: dict[str, int]
    public_note: str | None
