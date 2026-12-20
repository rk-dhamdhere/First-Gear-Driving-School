from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import require_roles
from app.models import User
from app.models.identity import UserRole
from app.models.onboarding import VehicleType
from app.schemas.package import (
    PackageOrder,
    PackageOut,
    PackagePage,
    PackagePatch,
    PackageSort,
)
from app.services import package_service

router = APIRouter(prefix="/packages", tags=["packages"])
_PACKAGE_READERS = (
    UserRole.OWNER,
    UserRole.OFFICER,
    UserRole.LEARNER,
    UserRole.INSTRUCTOR,
)


@router.get("", response_model=PackagePage)
def list_packages(
    active: bool | None = Query(default=None),
    vehicle_type: VehicleType | None = Query(default=None),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    sort_by: PackageSort = "name",
    order: PackageOrder = "asc",
    user: User = Depends(require_roles(*_PACKAGE_READERS)),
    db: Session = Depends(get_db),
) -> PackagePage:
    if user.role is not UserRole.OWNER:
        active = True
    rows, total = package_service.list_packages(
        db,
        active=active,
        vehicle_type=vehicle_type,
        offset=offset,
        limit=limit,
        sort_by=sort_by,
        order=order,
    )
    return PackagePage(
        items=[PackageOut.model_validate(row) for row in rows],
        total=total,
        offset=offset,
        limit=limit,
    )


@router.get(
    "/public", response_model=list[PackageOut], summary="Public: courses on sale"
)
def list_public_packages(db: Session = Depends(get_db)) -> list[PackageOut]:
    rows, _ = package_service.list_packages(
        db, active=True, vehicle_type=None, offset=0, limit=100, sort_by="price", order="asc"
    )
    return [PackageOut.model_validate(row) for row in rows]


@router.get("/{package_id}", response_model=PackageOut)
def get_package(
    package_id: UUID,
    user: User = Depends(require_roles(*_PACKAGE_READERS)),
    db: Session = Depends(get_db),
) -> PackageOut:
    package = package_service.get_package(db, package_id)
    if not package.is_active and user.role is not UserRole.OWNER:
        raise AppException(404, "Package not found.", code="PACKAGE_NOT_FOUND")
    return PackageOut.model_validate(package)


@router.patch("/{package_id}", response_model=PackageOut)
def update_package(
    package_id: UUID,
    body: PackagePatch,
    user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
) -> PackageOut:
    package = package_service.update_package(db, package_id, user, body)
    db.commit()
    return PackageOut.model_validate(package)
