from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Annotated, Any, Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.models.finance import PaymentProvider
from app.models.fleet import ImpactOutcome
from app.models.training import ProofPhase, ReadinessFlag, SessionStatus
from app.schemas.automation import RequiredText
from app.schemas.common import OrmModel

Odometer = Annotated[int, Field(ge=0, le=2_000_000)]


# --- Proof of lesson ---


class ProofCode(BaseModel):
    code: str
    # Show this as a QR code. It holds the same code, for scanning instead of typing.
    qr_payload: str
    expires_at: datetime


class ProofVerify(BaseModel):
    code: Annotated[str, Field(pattern=r"^[0-9]{4}$")]
    odometer_km: Odometer | None = None


class ProofException(BaseModel):
    reason: Annotated[RequiredText, Field(max_length=500)]
    odometer_km: Odometer | None = None


class ProofResult(BaseModel):
    phase: ProofPhase
    lesson_status: SessionStatus


# --- Test readiness ---


class WeightsIn(BaseModel):
    mock_tests: int = Field(ge=0, le=100)
    simulator: int = Field(ge=0, lt=100)
    attendance: int = Field(ge=0, le=100)
    skills: int = Field(ge=0, le=100)

    @model_validator(mode="after")
    def add_up_to_100(self) -> Self:
        if self.mock_tests + self.simulator + self.attendance + self.skills != 100:
            raise ValueError("The weights must add up to 100.")
        return self


class WeightsOut(OrmModel):
    version: int
    mock_tests: int
    simulator: int
    attendance: int
    skills: int


class ReadinessOut(OrmModel):
    enrollment_id: UUID
    is_advisory: Literal[True] = True
    score: Decimal | None
    weights_version: int
    score_version: int
    inputs: dict[str, Any]
    missing_inputs: list[str]
    test_at: datetime | None
    flag: ReadinessFlag | None
    computed_at: datetime


class AtRiskLearner(BaseModel):
    learner_id: UUID
    learner_name: str
    readiness: ReadinessOut


# --- Driving passport ---


class SignOffIn(BaseModel):
    public_note: str | None = Field(default=None, max_length=500)


class PassportCreate(BaseModel):
    # The link shows the learner's name and results to anyone who has it.
    consent: Literal[True]
    expires_in_days: int = Field(default=30, ge=1, le=90)


class PassportCreated(BaseModel):
    id: UUID
    # Shown only now. Open with GET /api/v1/passports/{token}.
    token: str
    expires_at: datetime


class PassportLink(OrmModel):
    id: UUID
    expires_at: datetime


class MockTestResult(OrmModel):
    correct_answers: int
    total_questions: int
    passed: bool
    attempted_at: datetime


class SignOffSummary(BaseModel):
    instructor_name: str
    public_note: str | None
    signed_at: datetime


class PassportSummary(BaseModel):
    learner_name: str
    package_name: str
    # Booked time of the completed lessons.
    hours_driven: float
    # None (N/A) when no lesson has both odometer readings.
    km_logged: int | None
    simulator_hours: float
    mock_tests: list[MockTestResult]
    sign_off: SignOffSummary
    expires_at: datetime


# --- Impact alerts and fleet health ---


class ImpactSimulate(BaseModel):
    vehicle_id: UUID
    g_force: float = Field(gt=0, le=200, allow_inf_nan=False)


class ImpactReview(BaseModel):
    outcome: ImpactOutcome


class ImpactOut(OrmModel):
    id: UUID
    vehicle_id: UUID
    reservation_id: UUID
    occurred_at: datetime
    g_force: float
    latitude: float | None
    longitude: float | None
    is_simulated: bool
    outcome: ImpactOutcome | None
    reviewed_at: datetime | None


class Deduction(BaseModel):
    reason: str
    points: int


class VehicleHealth(BaseModel):
    vehicle_id: UUID
    name: str
    window_start: date
    window_end: date
    # None when an input is missing.
    health_score: int | None
    deductions: list[Deduction]
    missing_inputs: list[str]
    distance_km: int | None
    fuel_cost: Decimal
    maintenance_cost: Decimal
    # None (N/A) when the distance is unknown or zero.
    cost_per_km: Decimal | None


# --- Payment links ---


class PaymentLinkCreate(BaseModel):
    provider: PaymentProvider
    amount: Decimal = Field(gt=0, max_digits=10, decimal_places=2)


class PaymentLinkCreated(OrmModel):
    # Set this as reference_id (Razorpay) or link_id (Cashfree) on the link.
    id: UUID
    provider: PaymentProvider
    amount: Decimal
    is_sandbox: Literal[True] = True


class WebhookResult(StrEnum):
    RECORDED = "recorded"
    DUPLICATE = "duplicate"
    IGNORED = "ignored"
