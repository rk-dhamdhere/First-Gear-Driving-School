from uuid import UUID

from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models import Enrollment, Learner, Package, User
from app.models.onboarding import LearnerStatus
from app.services.events import record

TRANSITIONS = {
    LearnerStatus.ENQUIRY: {
        LearnerStatus.TRIAL,
        LearnerStatus.ENROLLED,
        LearnerStatus.COLD_CLOSED,
    },
    LearnerStatus.TRIAL: {LearnerStatus.ENROLLED, LearnerStatus.COLD_CLOSED},
    LearnerStatus.ENROLLED: set(),
    LearnerStatus.COLD_CLOSED: {LearnerStatus.ENQUIRY},
}


def new_enrollment(learner_id: UUID, package: Package) -> Enrollment:
    """Copies the terms, so later package changes do not touch this learner."""
    return Enrollment(
        learner_id=learner_id,
        package_id=package.id,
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
        includes_govt_fee=package.includes_govt_fee,
    )


def change_status(
    db: Session, actor: User, learner: Learner, new_status: LearnerStatus
) -> None:
    """Lock the learner row before calling. No-op when the status is unchanged."""
    old_status = learner.status
    if new_status == old_status:
        return
    if new_status not in TRANSITIONS[old_status]:
        raise AppException(
            409, f"A learner cannot move from {old_status} to {new_status}."
        )
    learner.status = new_status
    record(
        db,
        actor,
        "learner.status_changed",
        learner,
        {"from": old_status, "to": new_status},
    )
