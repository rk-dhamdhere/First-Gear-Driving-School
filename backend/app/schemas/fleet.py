from uuid import UUID

from app.models.onboarding import VehicleType
from app.models.scheduling import Gender, ShiftType
from app.schemas.common import OrmModel


class VehicleOut(OrmModel):
    id: UUID
    name: str
    vehicle_type: VehicleType
    model: str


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
