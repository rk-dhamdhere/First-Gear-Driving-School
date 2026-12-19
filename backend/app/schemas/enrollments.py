from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel

from app.models.onboarding import EnrollmentStatus, VehicleType
from app.schemas.common import OrmModel


class PackageOut(OrmModel):
    id: UUID
    code: str
    name: str
    vehicle_type: VehicleType | None
    price: Decimal
    lesson_quota: int
    lesson_duration_min: int
    simulator_quota: int
    extra_lesson_rate: Decimal | None
    allow_late_cancel_deduction: bool
    includes_road_signs: bool
    includes_theory_classes: bool
    includes_home_pickup: bool
    includes_licence_help: bool
    includes_govt_fee: bool


class EnrollmentCreate(BaseModel):
    package_id: UUID


class EnrollmentOut(OrmModel):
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
