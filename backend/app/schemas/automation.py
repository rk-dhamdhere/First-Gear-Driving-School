from datetime import datetime
from enum import StrEnum
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.models.onboarding import LearnerStatus, VehicleType
from app.models.reliability import NotificationChannel
from app.schemas.common import Email

# Same rule as PHONE_IS_E164 in the database.
Phone = Annotated[str, StringConstraints(pattern=r"^\+[1-9][0-9]{7,14}$")]
RequiredText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class DeliveryOutcome(StrEnum):
    SENT = "SENT"
    FAILED = "FAILED"
    # For example a timeout: the message may have gone out.
    UNKNOWN = "UNKNOWN"


class ClaimResponse(BaseModel):
    send: bool
    channel: NotificationChannel | None = None
    destination: str | None = None
    template: str | None = None
    params: dict[str, str] = {}
    body: str | None = None


class DeliveryReport(BaseModel):
    outcome: DeliveryOutcome
    error: str | None = Field(default=None, max_length=2000)


class OptOut(BaseModel):
    phone: Phone


class FailedEvent(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    idempotency_key: str
    retry_count: int
    last_error: str | None
    created_at: datetime


class EnquiryCreate(BaseModel):
    full_name: Annotated[RequiredText, Field(max_length=200)]
    phone: Phone
    email: Email | None = None
    vehicle_pref: VehicleType | None = None
    wants_woman_instructor: bool = False
    pickup_location: str | None = Field(default=None, max_length=500)
    has_learner_licence: bool | None = None


class EnquiryCreated(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    status: LearnerStatus


class BreakdownCreate(BaseModel):
    vehicle_id: UUID
    description: RequiredText
    location: str | None = Field(default=None, max_length=500)


class BreakdownConfirm(BaseModel):
    reservation_ids: list[UUID] = Field(min_length=1)
