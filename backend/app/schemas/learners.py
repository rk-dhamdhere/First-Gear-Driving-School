from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, StringConstraints

from app.models.onboarding import LearnerStatus, VehicleType
from app.schemas.common import Email, Name, OrmModel, Phone

Address = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]


class LearnerCreate(BaseModel):
    full_name: Name
    phone: Phone
    email: Email | None = None
    vehicle_pref: VehicleType | None = None
    wants_woman_instructor: bool = False
    pickup_location: Address | None = None
    # None when the learner was not asked.
    has_learner_licence: bool | None = None


class LearnerUpdate(BaseModel):
    """Only the fields sent are changed; the None defaults are never stored."""

    full_name: Name = None
    phone: Phone = None
    email: Email | None = None
    vehicle_pref: VehicleType | None = None
    wants_woman_instructor: bool = None
    pickup_location: Address | None = None
    has_learner_licence: bool | None = None
    status: LearnerStatus = None


class LearnerOut(OrmModel):
    id: UUID
    user_id: UUID | None
    full_name: str
    phone: str
    email: str | None
    status: LearnerStatus
    vehicle_pref: VehicleType | None
    wants_woman_instructor: bool
    pickup_location: str | None
    has_learner_licence: bool | None
    created_at: datetime


class LoginCreate(BaseModel):
    # Needed when family members share the contact phone: a login phone is unique.
    phone: Phone | None = None
