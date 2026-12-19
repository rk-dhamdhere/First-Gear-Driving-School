from datetime import datetime, timedelta
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints, model_validator

from app.models.scheduling import ReservationType
from app.models.training import LessonType, PickupMode, SessionStatus
from app.schemas.common import OrmModel

# Turnaround after each lesson: the car must reach the next pick-up.
Buffer = Annotated[int, Field(ge=15, le=30)]
Reason = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
]


class LessonCreate(BaseModel):
    learner_id: UUID | None = None
    vehicle_id: UUID
    instructor_id: UUID
    start_at: AwareDatetime
    pickup_mode: PickupMode = PickupMode.SCHOOL
    # For HOME only. Left out, it is the learner's saved pickup location.
    pickup_address: Reason | None = None
    # Left out, it follows the pickup. Only staff can set it.
    travel_buffer_min: Buffer | None = None
    # None books the trial lesson.
    enrollment_id: UUID | None = None
    # Paid on top of the package instead of using its quota. Staff only.
    extra: bool = False

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.pickup_address and self.pickup_mode != PickupMode.HOME:
            raise ValueError("pickup_address is only for pickup_mode HOME.")
        return self


class RtoDutyCreate(BaseModel):
    """No vehicle here: it is always the car the learner practised in."""

    learner_id: UUID | None = None
    enrollment_id: UUID
    instructor_id: UUID
    start_at: AwareDatetime
    duration_min: int = Field(ge=30, le=480)
    travel_buffer_min: Buffer = 15


class SimulatorSessionCreate(BaseModel):
    learner_id: UUID | None = None
    enrollment_id: UUID
    simulator_id: UUID
    start_at: AwareDatetime


class BlockCreate(BaseModel):
    """Takes a vehicle or simulator, or an instructor, off the timetable."""

    reservation_type: Literal[
        ReservationType.MAINTENANCE, ReservationType.INSTRUCTOR_OFF
    ]
    vehicle_id: UUID | None = None
    simulator_id: UUID | None = None
    instructor_id: UUID | None = None
    start_at: AwareDatetime
    end_at: AwareDatetime

    @model_validator(mode="after")
    def check(self) -> Self:
        machines = [self.vehicle_id, self.simulator_id].count(None)
        is_off = self.reservation_type == ReservationType.INSTRUCTOR_OFF
        if is_off != (self.instructor_id is not None) or machines != 1 + is_off:
            raise ValueError("Give one vehicle or simulator, or an instructor for leave.")
        if not timedelta(0) < self.end_at - self.start_at:
            raise ValueError("end_at must be after start_at.")
        return self


class Reschedule(BaseModel):
    """Only the fields sent are changed. The length stays the same."""

    start_at: AwareDatetime = None
    vehicle_id: UUID = None
    instructor_id: UUID = None
    simulator_id: UUID = None


class Cancel(BaseModel):
    reason: Reason
    # A late cancellation by staff costs the learner a lesson only if staff say so.
    deduct_lesson: bool = False


class InstructorAvailabilityCreate(BaseModel):
    start_at: AwareDatetime
    end_at: AwareDatetime

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at.")
        return self


class InstructorShiftUpdate(BaseModel):
    shift_type: Literal["MORNING", "EVENING", "SPLIT"]
    weekly_off_days: list[int] = Field(default_factory=list, max_length=7)

    @model_validator(mode="after")
    def check(self) -> Self:
        if any(day < 1 or day > 7 for day in self.weekly_off_days):
            raise ValueError("weekly_off_days must contain ISO weekdays from 1 to 7.")
        if len(set(self.weekly_off_days)) != len(self.weekly_off_days):
            raise ValueError("weekly_off_days cannot contain duplicates.")
        return self


class LessonOut(OrmModel):
    id: UUID
    learner_id: UUID
    enrollment_id: UUID | None
    lesson_type: LessonType
    status: SessionStatus
    pickup_mode: PickupMode
    pickup_address: str | None
    cancelled_at: datetime | None
    cancellation_reason: str | None
    quota_deducted: bool


class ReservationOut(OrmModel):
    id: UUID
    reservation_type: ReservationType
    vehicle_id: UUID | None
    instructor_id: UUID | None
    simulator_id: UUID | None
    start_at: datetime
    end_at: datetime
    travel_buffer_min: int
    is_active: bool
    lesson: LessonOut | None = None


class SlotOut(BaseModel):
    """Either a vehicle and an instructor, or a simulator."""

    start_at: datetime
    end_at: datetime
    vehicle_id: UUID | None = None
    instructor_id: UUID | None = None
    simulator_id: UUID | None = None
