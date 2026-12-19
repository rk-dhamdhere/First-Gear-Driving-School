from datetime import date, datetime
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from pydantic import Field, StringConstraints

from app.models.onboarding import VehicleType
from app.models.scheduling import Gender, ShiftType, VehicleStatus
from app.schemas.common import OrmModel

RequiredText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class VehicleOut(OrmModel):
    id: UUID
    name: str
    registration_number: str
    vehicle_type: VehicleType
    model: str
    is_dual_control: bool
    status: VehicleStatus
    insurance_due_date: date | None
    puc_due_date: date | None
    service_due_date: date | None
    odometer_km: int
    created_at: datetime
    updated_at: datetime


class VehicleCreate(OrmModel):
    name: RequiredText
    registration_number: RequiredText
    vehicle_type: VehicleType
    model: RequiredText
    is_dual_control: bool = False
    insurance_due_date: date | None = None
    puc_due_date: date | None = None
    service_due_date: date | None = None
    odometer_km: int = Field(default=0, ge=0)


class VehicleUpdate(OrmModel):
    name: RequiredText | None = None
    registration_number: RequiredText | None = None
    vehicle_type: VehicleType | None = None
    model: RequiredText | None = None
    is_dual_control: bool | None = None
    insurance_due_date: date | None = None
    puc_due_date: date | None = None
    service_due_date: date | None = None


class VehicleStatusUpdate(OrmModel):
    status: VehicleStatus
    reason: RequiredText


class OdometerUpdate(OrmModel):
    odometer_km: int = Field(ge=0)


class MaintenanceCreate(OrmModel):
    vehicle_id: UUID
    reservation_id: UUID | None = None
    service_date: date
    description: RequiredText
    odometer_km: int = Field(ge=0)
    cost: Decimal = Field(ge=0, decimal_places=2)


class MaintenanceOut(OrmModel):
    id: UUID
    vehicle_id: UUID
    reservation_id: UUID | None
    service_date: date
    description: str
    odometer_km: int
    cost: Decimal
    created_at: datetime


class FuelRecordCreate(OrmModel):
    vehicle_id: UUID
    filled_at: datetime
    litres: Decimal = Field(gt=0, decimal_places=2)
    cost: Decimal = Field(ge=0, decimal_places=2)
    odometer_km: int = Field(ge=0)


class FuelRecordOut(OrmModel):
    id: UUID
    vehicle_id: UUID
    filled_at: datetime
    litres: Decimal
    cost: Decimal
    odometer_km: int
    created_at: datetime


class InstructorOut(OrmModel):
    id: UUID
    full_name: str
    gender: Gender
    shift_type: ShiftType
    # ISO weekdays: 1 = Monday, 7 = Sunday.
    weekly_off_days: list[int]


class SimulatorOut(OrmModel):
    id: UUID
    name: str
