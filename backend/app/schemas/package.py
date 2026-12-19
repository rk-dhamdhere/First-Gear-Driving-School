from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.onboarding import VehicleType

Money = Annotated[
    Decimal, Field(ge=0, max_digits=10, decimal_places=2, allow_inf_nan=False)
]


class PackageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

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
    is_active: bool
    created_at: datetime
    updated_at: datetime


class PackagePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    vehicle_type: VehicleType | None = None
    price: Money | None = None
    lesson_quota: int | None = Field(default=None, gt=0)
    lesson_duration_min: int | None = Field(default=None, gt=0)
    simulator_quota: int | None = Field(default=None, ge=0)
    extra_lesson_rate: Money | None = None
    allow_late_cancel_deduction: bool | None = None
    includes_road_signs: bool | None = None
    includes_theory_classes: bool | None = None
    includes_home_pickup: bool | None = None
    includes_licence_help: bool | None = None
    includes_govt_fee: bool | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def require_changes(self) -> "PackagePatch":
        if not self.model_fields_set:
            raise ValueError("At least one package field must be provided.")
        return self


class PackagePage(BaseModel):
    items: list[PackageOut]
    total: int
    offset: int
    limit: int


PackageSort = Literal["name", "price", "lesson_quota", "created_at"]
PackageOrder = Literal["asc", "desc"]
