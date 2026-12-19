from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models import (
    AuditEvent,
    Enrollment,
    FollowUpLog,
    Learner,
    Lesson,
    OutboxEvent,
    Package,
    Reservation,
    User,
)
from app.models.identity import UserRole
from app.models.onboarding import EnrollmentStatus, LearnerStatus
from app.models.reliability import FollowUpStopReason
from app.models.scheduling import Instructor


def create_enrollment(
    db: Session,
    actor: User,
    *,
    learner_id: UUID | None,
    package_id: UUID,
) -> Enrollment:
    learner = _resolve_learner(db, actor, learner_id)
    if learner is None:
        raise AppException(404, "Learner not found.", code="LEARNER_NOT_FOUND")

    package = db.get(Package, package_id, with_for_update=True)
    if package is None:
        raise AppException(404, "Package not found.", code="PACKAGE_NOT_FOUND")
    if not package.is_active:
        raise AppException(409, "This package is inactive.", code="PACKAGE_INACTIVE")
    if package.code == "REFRESHER":
        raise AppException(
            503,
            "Refresher eligibility cannot be verified until licence-document fields are added to the database.",
            code="REFRESHER_ELIGIBILITY_UNAVAILABLE",
        )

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

    enrollment = Enrollment(
        learner_id=learner.id,
        package_id=package.id,
        status=EnrollmentStatus.ACTIVE,
        lesson_quota=package.lesson_quota,
        lesson_duration_min=package.lesson_duration_min,
        simulator_quota=package.simulator_quota,
        agreed_price=package.price,
        extra_lesson_rate=package.extra_lesson_rate,
        allow_late_cancel_deduction=package.allow_late_cancel_deduction,
        includes_road_signs=package.includes_road_signs,
        includes_theory_classes=package.includes_theory_classes,
        includes_home_pickup=package.includes_home_pickup,
        includes_licence_help=package.includes_licence_help,
    )
    db.add(enrollment)
    previous_learner_status = learner.status.value
    learner.status = LearnerStatus.ENROLLED
    now = datetime.now(UTC)

    for follow_up in db.scalars(
        select(FollowUpLog)
        .where(
            FollowUpLog.learner_id == learner.id,
            FollowUpLog.notification_id.is_(None),
            FollowUpLog.stop_reason.is_(None),
        )
        .with_for_update()
    ):
        follow_up.stop_reason = FollowUpStopReason.CONVERTED
        follow_up.stopped_at = now

    db.flush()
    db.add(
        AuditEvent(
            actor_user_id=actor.id,
            action="enrollment.created",
            entity_type="enrollment",
            entity_id=enrollment.id,
            details={
                "previous": {"learner_status": previous_learner_status},
                "new": {
                    "learner_status": LearnerStatus.ENROLLED.value,
                    "package_id": str(package.id),
                    "agreed_price": str(package.price),
                    "lesson_quota": package.lesson_quota,
                    "lesson_duration_min": package.lesson_duration_min,
                    "simulator_quota": package.simulator_quota,
                    "includes_road_signs": package.includes_road_signs,
                    "includes_theory_classes": package.includes_theory_classes,
                    "includes_home_pickup": package.includes_home_pickup,
                    "includes_licence_help": package.includes_licence_help,
                },
            },
        )
    )
    db.add(
        OutboxEvent(
            event_type="enrollment.created",
            payload={
                "enrollment_id": str(enrollment.id),
                "learner_id": str(learner.id),
            },
            idempotency_key=f"enrollment.created:{enrollment.id}",
        )
    )
    db.flush()
    return enrollment


def get_enrollment(db: Session, actor: User, enrollment_id: UUID) -> Enrollment:
    enrollment = db.get(Enrollment, enrollment_id)
    if enrollment is None or not _can_access_learner(db, actor, enrollment.learner_id):
        raise AppException(404, "Enrollment not found.", code="ENROLLMENT_NOT_FOUND")
    return enrollment


def get_learner_enrollments(
    db: Session, actor: User, learner_id: UUID
) -> list[Enrollment]:
    learner = db.get(Learner, learner_id)
    if learner is None or not _can_access_learner(db, actor, learner_id):
        raise AppException(404, "Learner not found.", code="LEARNER_NOT_FOUND")
    return list(
        db.scalars(
            select(Enrollment)
            .where(Enrollment.learner_id == learner_id)
            .order_by(Enrollment.created_at.desc(), Enrollment.id)
        )
    )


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


def _resolve_learner(
    db: Session, actor: User, learner_id: UUID | None
) -> Learner | None:
    if actor.role is UserRole.LEARNER:
        if learner_id is not None:
            return db.scalars(
                select(Learner)
                .where(Learner.id == learner_id, Learner.user_id == actor.id)
                .with_for_update()
            ).one_or_none()
        learner = db.scalars(
            select(Learner)
            .where(Learner.user_id == actor.id)
            .with_for_update()
        ).one_or_none()
        return learner
    if learner_id is None:
        raise AppException(
            422, "learner_id is required for staff enrollment.", code="LEARNER_REQUIRED"
        )
    return db.get(Learner, learner_id, with_for_update=True)


def _can_access_learner(db: Session, actor: User, learner_id: UUID) -> bool:
    if actor.role in (UserRole.OWNER, UserRole.OFFICER):
        return True
    if actor.role is UserRole.LEARNER:
        return db.scalar(
            select(Learner.id).where(
                Learner.id == learner_id,
                Learner.user_id == actor.id,
            )
        ) is not None
    if actor.role is UserRole.INSTRUCTOR:
        return db.scalar(
            select(Lesson.id)
            .join(Reservation, Reservation.id == Lesson.reservation_id)
            .join(Instructor, Instructor.id == Reservation.instructor_id)
            .where(
                Lesson.learner_id == learner_id,
                Instructor.user_id == actor.id,
            )
            .limit(1)
        ) is not None
    return False
