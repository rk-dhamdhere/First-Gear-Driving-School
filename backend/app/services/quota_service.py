from decimal import Decimal
from uuid import UUID

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models import Enrollment, Lesson, SimulatorSession
from app.models.training import LessonType, SessionStatus
from app.schemas.enrollment import EnrollmentQuota


def calculate_quota(
    *,
    total_lessons: int,
    completed_lessons: int,
    cancelled_lessons: int,
    quota_deductions: int,
    extra_lessons: int,
    extra_lesson_rate: Decimal | None,
    simulator_required: int,
    simulator_completed: int,
) -> EnrollmentQuota:
    extra_charges = (extra_lesson_rate or Decimal("0.00")) * extra_lessons
    return EnrollmentQuota(
        total_lessons=total_lessons,
        completed_lessons=completed_lessons,
        cancelled_lessons=cancelled_lessons,
        quota_deductions=quota_deductions,
        remaining_lessons=max(0, total_lessons - completed_lessons - quota_deductions),
        extra_lessons=extra_lessons,
        extra_lesson_charges=extra_charges,
        simulator_required=simulator_required,
        simulator_completed=simulator_completed,
        simulator_remaining=max(0, simulator_required - simulator_completed),
    )


def get_enrollment_quota(db: Session, enrollment_id: UUID) -> EnrollmentQuota:
    enrollment = db.get(Enrollment, enrollment_id)
    if enrollment is None:
        raise AppException(404, "Enrollment not found.", code="ENROLLMENT_NOT_FOUND")

    completed, cancelled, deductions, extras = db.execute(
        select(
            func.count(
                case(
                    (
                        (Lesson.status == SessionStatus.COMPLETED)
                        & (
                            Lesson.lesson_type.in_(
                                (LessonType.COURSE, LessonType.REFRESHER)
                            )
                        ),
                        1,
                    )
                )
            ),
            func.count(case((Lesson.status == SessionStatus.CANCELLED, 1))),
            func.count(
                case(
                    (
                        Lesson.quota_deducted
                        | (
                            (Lesson.status == SessionStatus.NO_SHOW)
                            & Lesson.lesson_type.in_(
                                (LessonType.COURSE, LessonType.REFRESHER)
                            )
                        ),
                        1,
                    )
                )
            ),
            func.count(
                case(
                    (
                        (Lesson.lesson_type == LessonType.EXTRA)
                        & (Lesson.status == SessionStatus.COMPLETED),
                        1,
                    )
                )
            ),
        ).where(Lesson.enrollment_id == enrollment_id)
    ).one()
    simulator_completed = db.scalar(
        select(func.count(SimulatorSession.id)).where(
            SimulatorSession.enrollment_id == enrollment_id,
            SimulatorSession.status == SessionStatus.COMPLETED,
        )
    ) or 0
    return calculate_quota(
        total_lessons=enrollment.lesson_quota,
        completed_lessons=completed,
        cancelled_lessons=cancelled,
        quota_deductions=deductions,
        extra_lessons=extras,
        extra_lesson_rate=enrollment.extra_lesson_rate,
        simulator_required=enrollment.simulator_quota,
        simulator_completed=simulator_completed,
    )


def require_quota_available(
    db: Session, enrollment: Enrollment, *, is_extra: bool = False
) -> None:
    quota = get_enrollment_quota(db, enrollment.id)
    if not is_extra and quota.remaining_lessons == 0:
        raise AppException(
            409, "The enrollment lesson quota is exhausted.", code="QUOTA_EXHAUSTED"
        )
    if is_extra and enrollment.extra_lesson_rate is None:
        raise AppException(
            409,
            "The package does not allow paid extra lessons.",
            code="QUOTA_EXHAUSTED",
        )
