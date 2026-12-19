from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.onboarding import EnrollmentStatus


class EnrollmentCreate(BaseModel):
    learner_id: UUID | None = None
    package_id: UUID


class EnrollmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    learner_id: UUID
    package_id: UUID
    status: EnrollmentStatus
    lesson_quota: int
    lesson_duration_min: int
    simulator_quota: int
    agreed_price: Decimal
    extra_lesson_rate: Decimal | None
    allow_late_cancel_deduction: bool
    includes_road_signs: bool
    includes_theory_classes: bool
    includes_home_pickup: bool
    includes_licence_help: bool
    includes_govt_fee: bool
    created_at: datetime
    updated_at: datetime


class EnrollmentTargetStatus(StrEnum):
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class EnrollmentStatusUpdate(BaseModel):
    status: EnrollmentTargetStatus
    reason: str | None = Field(default=None, min_length=1, max_length=500)

    @model_validator(mode="after")
    def cancellation_needs_reason(self) -> "EnrollmentStatusUpdate":
        if self.status is EnrollmentTargetStatus.CANCELLED and not (
            self.reason and self.reason.strip()
        ):
            raise ValueError("A cancellation reason is required.")
        return self


class EnrollmentQuota(BaseModel):
    total_lessons: int
    completed_lessons: int
    cancelled_lessons: int
    quota_deductions: int
    remaining_lessons: int
    extra_lessons: int
    extra_lesson_charges: Decimal
    simulator_required: int
    simulator_completed: int
    simulator_remaining: int
