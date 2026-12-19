from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.onboarding import VehicleType


class InternalNotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    category: str
    severity: str
    title: str
    body: str
    entity_type: str | None
    entity_id: UUID | None
    read_at: datetime | None
    acknowledged_at: datetime | None
    created_at: datetime


class WaitlistCreate(BaseModel):
    learner_id: UUID
    enrollment_id: UUID | None = None
    desired_start_at: datetime
    desired_end_at: datetime
    vehicle_type: VehicleType | None = None
    vehicle_id: UUID | None = None
    instructor_id: UUID | None = None
    communication_consent: bool = False


class WaitlistOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    learner_id: UUID
    enrollment_id: UUID | None
    desired_start_at: datetime
    desired_end_at: datetime
    vehicle_type: VehicleType | None
    status: str
    communication_consent: bool
    priority: int
    expires_at: datetime | None
    created_at: datetime


class WaitlistOfferCreate(BaseModel):
    vehicle_id: UUID
    instructor_id: UUID
    expires_in_minutes: int = Field(default=15, ge=1, le=1440)


class WaitlistOfferOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    entry_id: UUID
    vehicle_id: UUID
    instructor_id: UUID
    reservation_id: UUID | None
    offered_at: datetime
    expires_at: datetime
    status: str
    accepted_at: datetime | None
