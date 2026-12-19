from datetime import date
from uuid import UUID

from pydantic import BaseModel

from app.models.training import RtoStatus
from app.schemas.common import OrmModel
from app.services.policies import LicenceValidityStatus


class RtoCaseCreate(BaseModel):
    enrollment_id: UUID


class LicenceDates(BaseModel):
    """As printed on the learner's licence, which staff have seen."""

    issue_date: date
    # Left out: 6 calendar months after the issue date.
    expiry_date: date | None = None


class PracticeCar(BaseModel):
    vehicle_id: UUID


class TestResult(BaseModel):
    passed: bool


class RtoCaseOut(OrmModel):
    id: UUID
    enrollment_id: UUID
    status: RtoStatus
    ll_issue_date: date | None
    ll_eligibility_date: date | None
    ll_expiry_date: date | None
    assigned_practice_vehicle_id: UUID | None
    rto_duty_reservation_id: UUID | None
    # Worked out from the dates on every read. None until the dates are recorded.
    licence: LicenceValidityStatus | None = None
    days_until_expiry: int | None = None
