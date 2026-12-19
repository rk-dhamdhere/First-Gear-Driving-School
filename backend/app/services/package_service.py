from typing import Any
from decimal import Decimal
from enum import Enum
from uuid import UUID

from sqlalchemy import asc, desc, func, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models import AuditEvent, Package, User
from app.models.identity import UserRole
from app.models.onboarding import VehicleType
from app.schemas.package import PackageOrder, PackagePatch, PackageSort

_PATCHABLE = {
    "name",
    "vehicle_type",
    "price",
    "lesson_quota",
    "lesson_duration_min",
    "simulator_quota",
    "extra_lesson_rate",
    "allow_late_cancel_deduction",
    "includes_road_signs",
    "includes_theory_classes",
    "includes_home_pickup",
    "includes_licence_help",
    "includes_govt_fee",
    "is_active",
}
_NON_NULLABLE = {
    "name",
    "price",
    "lesson_quota",
    "lesson_duration_min",
    "simulator_quota",
    "allow_late_cancel_deduction",
    "includes_road_signs",
    "includes_theory_classes",
    "includes_home_pickup",
    "includes_licence_help",
    "includes_govt_fee",
    "is_active",
}


def list_packages(
    db: Session,
    *,
    active: bool | None,
    vehicle_type: VehicleType | None,
    offset: int,
    limit: int,
    sort_by: PackageSort,
    order: PackageOrder,
) -> tuple[list[Package], int]:
    filters = []
    if active is not None:
        filters.append(Package.is_active.is_(active))
    if vehicle_type is not None:
        filters.append(Package.vehicle_type == vehicle_type)
    total = db.scalar(select(func.count()).select_from(Package).where(*filters)) or 0
    sort_column = getattr(Package, sort_by)
    ordering = asc(sort_column) if order == "asc" else desc(sort_column)
    rows = db.scalars(
        select(Package)
        .where(*filters)
        .order_by(ordering, Package.id)
        .offset(offset)
        .limit(limit)
    )
    return list(rows), total


def get_package(db: Session, package_id: UUID) -> Package:
    package = db.get(Package, package_id)
    if package is None:
        raise AppException(404, "Package not found.", code="PACKAGE_NOT_FOUND")
    return package


def update_package(
    db: Session, package_id: UUID, actor: User, body: PackagePatch
) -> Package:
    package = db.get(Package, package_id, with_for_update=True)
    if package is None:
        raise AppException(404, "Package not found.", code="PACKAGE_NOT_FOUND")

    changes = body.model_dump(exclude_unset=True)
    if not changes or any(key not in _PATCHABLE for key in changes):
        raise AppException(
            422,
            "Invalid package configuration.",
            code="INVALID_PACKAGE_CONFIGURATION",
        )
    if any(value is None for key, value in changes.items() if key in _NON_NULLABLE):
        raise AppException(
            422,
            "Required package configuration fields cannot be null.",
            code="INVALID_PACKAGE_CONFIGURATION",
        )
    if "name" in changes:
        changes["name"] = changes["name"].strip()
        if not changes["name"]:
            raise AppException(
                422,
                "Package name cannot be blank.",
                code="INVALID_PACKAGE_CONFIGURATION",
            )

    previous = {key: _audit_value(getattr(package, key)) for key in changes}
    for key, value in changes.items():
        setattr(package, key, value)
    db.add(
        AuditEvent(
            actor_user_id=actor.id,
            action="package.configuration_changed",
            entity_type="package",
            entity_id=package.id,
            details={
                "previous": previous,
                "new": {key: _audit_value(value) for key, value in changes.items()},
            },
        )
    )
    db.flush()
    return package


def _audit_value(value: Any) -> Any:
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, Decimal):
        return str(value)
    return value
