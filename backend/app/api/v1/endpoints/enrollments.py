from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import require_roles
from app.models import User
from app.models.identity import UserRole
from app.models.onboarding import EnrollmentStatus
from app.schemas.enrollment import (
    EnrollmentCreate,
    EnrollmentOut,
    EnrollmentQuota,
    EnrollmentStatusUpdate,
)
from app.services import enrollment_service, quota_service

router = APIRouter(tags=["enrollments"])
_ENROLLMENT_READERS = (
    UserRole.OWNER,
    UserRole.OFFICER,
    UserRole.INSTRUCTOR,
    UserRole.LEARNER,
)


@router.post(
    "/enrollments",
    status_code=201,
    response_model=EnrollmentOut,
    summary="Enroll an existing learner in an active package",
)
def create_enrollment(
    body: EnrollmentCreate,
    user: User = Depends(
        require_roles(UserRole.OWNER, UserRole.OFFICER, UserRole.LEARNER)
    ),
    db: Session = Depends(get_db),
) -> EnrollmentOut:
    enrollment = enrollment_service.create_enrollment(
        db,
        user,
        learner_id=body.learner_id,
        package_id=body.package_id,
    )
    db.commit()
    return EnrollmentOut.model_validate(enrollment)


@router.post(
    "/learners/{learner_id}/enrollments",
    status_code=201,
    response_model=EnrollmentOut,
    summary="Enroll a learner from the existing learner-specific route",
)
def create_learner_enrollment(
    learner_id: UUID,
    body: EnrollmentCreate,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
) -> EnrollmentOut:
    if body.learner_id is not None and body.learner_id != learner_id:
        raise AppException(
            422, "Learner IDs do not match.", code="LEARNER_ID_MISMATCH"
        )
    enrollment = enrollment_service.create_enrollment(
        db, user, learner_id=learner_id, package_id=body.package_id
    )
    db.commit()
    return EnrollmentOut.model_validate(enrollment)


@router.get(
    "/enrollments/{enrollment_id}",
    response_model=EnrollmentOut,
    summary="Get an enrollment the caller is allowed to access",
)
def get_enrollment(
    enrollment_id: UUID,
    user: User = Depends(require_roles(*_ENROLLMENT_READERS)),
    db: Session = Depends(get_db),
) -> EnrollmentOut:
    enrollment = enrollment_service.get_enrollment(db, user, enrollment_id)
    return EnrollmentOut.model_validate(enrollment)


@router.get(
    "/learners/{learner_id}/enrollments",
    response_model=list[EnrollmentOut],
    summary="Get a learner's enrollment history",
)
def get_learner_enrollments(
    learner_id: UUID,
    user: User = Depends(require_roles(*_ENROLLMENT_READERS)),
    db: Session = Depends(get_db),
) -> list[EnrollmentOut]:
    enrollments = enrollment_service.get_learner_enrollments(db, user, learner_id)
    return [EnrollmentOut.model_validate(row) for row in enrollments]


@router.patch(
    "/enrollments/{enrollment_id}/status",
    response_model=EnrollmentOut,
    summary="Complete or cancel an active enrollment",
)
def update_enrollment_status(
    enrollment_id: UUID,
    body: EnrollmentStatusUpdate,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
) -> EnrollmentOut:
    enrollment = enrollment_service.update_enrollment_status(
        db,
        user,
        enrollment_id,
        EnrollmentStatus(body.status.value),
        body.reason,
    )
    db.commit()
    return EnrollmentOut.model_validate(enrollment)


@router.get(
    "/enrollments/{enrollment_id}/quota",
    response_model=EnrollmentQuota,
    summary="Read lesson and simulator quota usage",
)
def get_enrollment_quota(
    enrollment_id: UUID,
    user: User = Depends(require_roles(*_ENROLLMENT_READERS)),
    db: Session = Depends(get_db),
) -> EnrollmentQuota:
    enrollment_service.get_enrollment(db, user, enrollment_id)
    return quota_service.get_enrollment_quota(db, enrollment_id)
