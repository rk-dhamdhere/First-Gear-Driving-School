from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import STAFF, get_current_user, learner_access
from app.models import Enrollment, Learner, Package, User
from app.models.identity import UserRole
from app.models.onboarding import EnrollmentStatus, LearnerStatus
from app.schemas.enrollments import EnrollmentCreate, EnrollmentOut, PackageOut
from app.services.events import record, tell
from app.services.learners import change_status, new_enrollment

router = APIRouter(tags=["enrollments"])


@router.get("/packages", summary="List the packages on sale")
def list_packages(
    _: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[PackageOut]:
    return db.scalars(
        select(Package).where(Package.is_active).order_by(Package.price)
    ).all()


@router.post(
    "/learners/{learner_id}/enrollments", status_code=201, summary="Enroll a learner"
)
def create_enrollment(
    body: EnrollmentCreate,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EnrollmentOut:
    # Locked first, so a double click cannot enroll twice.
    db.refresh(learner, with_for_update=True)
    package = db.get(Package, body.package_id)
    if package is None or not package.is_active:
        raise AppException(404, "Package not found.")
    if db.scalar(
        select(Enrollment.id).where(
            Enrollment.learner_id == learner.id,
            Enrollment.package_id == package.id,
            Enrollment.status == EnrollmentStatus.ACTIVE,
        )
    ):
        raise AppException(409, "The learner is already enrolled in this package.")

    change_status(db, user, learner, LearnerStatus.ENROLLED)
    enrollment = new_enrollment(learner.id, package)
    db.add(enrollment)
    db.flush()
    audit_id = record(
        db, user, "enrollment.created", enrollment, {"package": package.code}
    )
    tell(db, audit_id, learner, "enrolled", package=package.name)
    db.commit()
    return enrollment


@router.get("/learners/{learner_id}/enrollments", summary="List a learner's enrollments")
def list_enrollments(
    learner: Learner = Depends(
        learner_access(*STAFF, UserRole.LEARNER, UserRole.PARENT)
    ),
    db: Session = Depends(get_db),
) -> list[EnrollmentOut]:
    return db.scalars(
        select(Enrollment)
        .where(Enrollment.learner_id == learner.id)
        .order_by(Enrollment.created_at)
    ).all()
