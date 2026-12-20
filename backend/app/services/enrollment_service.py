from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.dependencies.auth import visible_learners
from app.models import AuditEvent, Enrollment, Learner, Package, User
from app.models.onboarding import EnrollmentStatus, LearnerStatus
from app.services.events import record, tell
from app.services.learners import change_status, new_enrollment


def create_enrollment(
    db: Session,
    actor: User,
    *,
    learner_id: UUID,
    package_id: UUID,
) -> Enrollment:
    # Locked first, so a double click cannot enroll twice.
    learner = db.get(Learner, learner_id, with_for_update=True)
    if learner is None:
        raise AppException(404, "Learner not found.", code="LEARNER_NOT_FOUND")
    package = db.get(Package, package_id)
    if package is None or not package.is_active:
        raise AppException(404, "Package not found.", code="PACKAGE_NOT_FOUND")
    duplicate = db.scalar(
        select(Enrollment.id).where(
            Enrollment.learner_id == learner.id,
            Enrollment.status == EnrollmentStatus.ACTIVE,
        )
    )
    if duplicate is not None:
        raise AppException(
            409,
            "The learner already has an active enrollment.",
            code="DUPLICATE_ACTIVE_ENROLLMENT",
        )

    # Also stops the enquiry follow-ups.
    change_status(db, actor, learner, LearnerStatus.ENROLLED)
    enrollment = new_enrollment(learner.id, package)
    db.add(enrollment)
    db.flush()
    audit_id = record(
        db, actor, "enrollment.created", enrollment, {"package": package.code}
    )
    tell(db, audit_id, learner, "enrolled", package=package.name)
    return enrollment


def get_enrollment(db: Session, actor: User, enrollment_id: UUID) -> Enrollment:
    enrollment = db.scalar(
        select(Enrollment).where(
            Enrollment.id == enrollment_id,
            Enrollment.learner_id.in_(
                visible_learners(actor).with_only_columns(Learner.id)
            ),
        )
    )
    if enrollment is None:
        raise AppException(404, "Enrollment not found.", code="ENROLLMENT_NOT_FOUND")
    return enrollment


def update_enrollment_status(
    db: Session,
    actor: User,
    enrollment_id: UUID,
    target: EnrollmentStatus,
    reason: str | None,
) -> Enrollment:
    enrollment = db.get(Enrollment, enrollment_id, with_for_update=True)
    if enrollment is None:
        raise AppException(404, "Enrollment not found.", code="ENROLLMENT_NOT_FOUND")
    if enrollment.status is not EnrollmentStatus.ACTIVE:
        raise AppException(
            409,
            "Only active enrollments can be completed or cancelled.",
            code="INVALID_ENROLLMENT_TRANSITION",
        )
    if target not in (EnrollmentStatus.COMPLETED, EnrollmentStatus.CANCELLED):
        raise AppException(
            422,
            "Unsupported enrollment status transition.",
            code="INVALID_ENROLLMENT_TRANSITION",
        )

    enrollment.status = target
    db.add(
        AuditEvent(
            actor_user_id=actor.id,
            action=f"enrollment.{target.value.lower()}",
            entity_type="enrollment",
            entity_id=enrollment.id,
            details={
                "previous": {"status": "ACTIVE"},
                "new": {"status": target.value},
                "reason": reason.strip() if reason else None,
            },
        )
    )
    db.flush()
    return enrollment
