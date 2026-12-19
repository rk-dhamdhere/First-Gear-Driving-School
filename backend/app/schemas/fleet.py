from datetime import date, datetime
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from pydantic import AwareDatetime, Field, StringConstraints

from app.models.onboarding import VehicleType
from app.models.scheduling import Gender, ShiftType, VehicleStatus
from app.schemas.billing import Money
from app.schemas.common import OrmModel

RequiredText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
# The lengths of the database columns.
VehicleName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)
]
Registration = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)
]
ModelName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
Odometer = Annotated[int, Field(ge=0, le=2_147_483_647)]


class VehicleOut(OrmModel):
    id: UUID
    name: str
    vehicle_type: VehicleType
    model: str


class FleetVehicleOut(VehicleOut):
    """With its papers: not for learners or parents."""

    registration_number: str
    is_dual_control: bool
    status: VehicleStatus
    insurance_due_date: date | None
    puc_due_date: date | None
    service_due_date: date | None
    odometer_km: int
    created_at: datetime
    updated_at: datetime


class VehicleCreate(OrmModel):
    name: VehicleName
    registration_number: Registration
    vehicle_type: VehicleType
    model: ModelName
    is_dual_control: bool = False
    insurance_due_date: date | None = None
    puc_due_date: date | None = None
    service_due_date: date | None = None
    odometer_km: Odometer = 0


class VehicleUpdate(OrmModel):
    """Only the fields sent are changed. Only the dates can be cleared."""

    name: VehicleName = None
    registration_number: Registration = None
    vehicle_type: VehicleType = None
    model: ModelName = None
    is_dual_control: bool = None
    insurance_due_date: date | None = None
    puc_due_date: date | None = None
    service_due_date: date | None = None


class VehicleStatusUpdate(OrmModel):
    status: VehicleStatus
    reason: RequiredText


class OdometerUpdate(OrmModel):
    odometer_km: Odometer


class MaintenanceCreate(OrmModel):
    vehicle_id: UUID
    reservation_id: UUID | None = None
    service_date: date
    description: RequiredText
    odometer_km: Odometer
    cost: Money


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
    filled_at: AwareDatetime
    litres: Decimal = Field(gt=0, max_digits=6, decimal_places=2)
    cost: Money
    odometer_km: Odometer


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


class FineCreate(OrmModel):
    vehicle_id: UUID
    challan_number: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)
    ]
    violation_at: AwareDatetime
    description: RequiredText
    amount: Money


class FineUpdate(OrmModel):
    """Only the fields sent are changed."""

    # When nobody had the vehicle booked at that time. None clears it.
    instructor_id: UUID | None = None
    # None marks it unpaid again.
    paid_at: AwareDatetime | None = None


class FineOut(OrmModel):
    id: UUID
    vehicle_id: UUID
    challan_number: str
    violation_at: datetime
    description: str
    amount: Decimal
    # Who had the vehicle at that time, if it was booked.
    reservation_id: UUID | None
    instructor_id: UUID | None
    paid_at: datetime | None
