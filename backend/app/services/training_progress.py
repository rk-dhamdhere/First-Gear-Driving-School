from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models import (
    Enrollment,
    Instructor,
    Learner,
    Lesson,
    LessonScorecard,
    MockTestAttempt,
    Package,
    ReadinessScore,
    Reservation,
    SimulatorSession,
    User,
)
from app.models.onboarding import EnrollmentStatus
from app.models.training import SessionStatus
from app.services.quota_service import get_enrollment_quota


def instructor_for_lesson(db: Session, user: User, lesson: Lesson) -> Instructor:
    instructor = db.scalar(select(Instructor).where(Instructor.user_id == user.id))
    if instructor is None:
        raise AppException(403, "Only an assigned instructor can assess this lesson.")
    reservation = db.get(Reservation, lesson.reservation_id)
    if reservation is None or reservation.instructor_id != instructor.id:
        raise AppException(403, "You are not assigned to this lesson.")
    return instructor


def valid_lesson_for_assessment(
    db: Session, lesson_id: UUID, user: User, learner_id: UUID | None = None
) -> Lesson:
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise AppException(404, "Booking not found.")
    if learner_id is not None and lesson.learner_id != learner_id:
        raise AppException(404, "Booking not found for this learner.")
    if lesson.status not in (SessionStatus.IN_PROGRESS, SessionStatus.COMPLETED):
        raise AppException(
            409, "A lesson must be in progress or completed before assessment."
        )
    if lesson.status == SessionStatus.CANCELLED:
        raise AppException(409, "Cancelled sessions cannot generate training progress.")
    instructor_for_lesson(db, user, lesson)
    if lesson.enrollment_id is not None:
        enrollment = db.get(Enrollment, lesson.enrollment_id)
        if enrollment is None or enrollment.learner_id != lesson.learner_id:
            raise AppException(409, "The lesson enrollment does not belong to the learner.")
    return lesson


def skill_performance(
    db: Session, enrollment_id: UUID | None, learner_id: UUID
) -> list[dict[str, Any]]:
    where = Lesson.learner_id == learner_id
    if enrollment_id is not None:
        where = where & (Lesson.enrollment_id == enrollment_id)
    rows = db.execute(
        select(LessonScorecard.skill_ratings, LessonScorecard.updated_at)
        .join(Lesson, Lesson.id == LessonScorecard.lesson_id)
        .where(where)
        .order_by(LessonScorecard.updated_at.desc())
    ).all()
    values: dict[str, list[int]] = {}
    latest: dict[str, int] = {}
    for ratings, _ in rows:
        if not isinstance(ratings, dict):
            continue
        for skill, rating in ratings.items():
            if skill.startswith("_") or type(rating) is not int or not 1 <= rating <= 5:
                continue
            values.setdefault(skill, []).append(rating)
            latest.setdefault(skill, rating)
    return [
        {
            "skill": skill,
            "average_rating": round(sum(ratings) / len(ratings), 2),
            "latest_rating": latest[skill],
            "assessment_count": len(ratings),
        }
        for skill, ratings in values.items()
    ]


def active_enrollment(db: Session, learner_id: UUID, requested: UUID | None) -> Enrollment | None:
    if requested is not None:
        row = db.get(Enrollment, requested)
        if row is None or row.learner_id != learner_id:
            raise AppException(404, "Enrollment not found.")
        return row
    return db.scalar(
        select(Enrollment)
        .where(
            Enrollment.learner_id == learner_id,
            Enrollment.status == EnrollmentStatus.ACTIVE,
        )
        .order_by(Enrollment.created_at.desc())
        .limit(1)
    )


def progress(db: Session, learner: Learner, enrollment_id: UUID | None = None) -> dict[str, Any]:
    enrollment = active_enrollment(db, learner.id, enrollment_id)
    if enrollment is None:
        total = completed = remaining = cancelled = 0
        simulator_required = simulator_completed = 0
        package = None
    else:
        quota = get_enrollment_quota(db, enrollment.id)
        total = quota.total_lessons
        completed = quota.completed_lessons
        remaining = quota.remaining_lessons
        cancelled = quota.cancelled_lessons
        simulator_required = quota.simulator_required
        simulator_completed = quota.simulator_completed
        package = db.get(Package, enrollment.package_id)
    practical = 100.0 * completed / total if total else 0.0
    simulator = (
        100.0 * simulator_completed / simulator_required if simulator_required else 100.0
        if enrollment is not None
        else 0.0
    )
    mock_attempts = db.scalars(
        select(MockTestAttempt)
        .where(MockTestAttempt.learner_id == learner.id)
        .order_by(MockTestAttempt.attempted_at.desc())
    ).all()
    passed_theory = sum(1 for attempt in mock_attempts if attempt.passed)
    theory = 100.0 * passed_theory / len(mock_attempts) if mock_attempts else 0.0
    skills = skill_performance(db, enrollment.id if enrollment else None, learner.id)
    weak = [row["skill"] for row in skills if row["average_rating"] < 3]
    cards = db.scalars(
        select(LessonScorecard)
        .join(Lesson, Lesson.id == LessonScorecard.lesson_id)
        .where(
            Lesson.learner_id == learner.id,
            Lesson.status.in_((SessionStatus.IN_PROGRESS, SessionStatus.COMPLETED)),
        )
        .order_by(LessonScorecard.updated_at.desc())
        .limit(10)
    ).all()
    recent = [
        {
            "id": card.id,
            "lesson_id": card.lesson_id,
            "skill_ratings": card.skill_ratings,
            "public_note": card.public_note,
            "internal_note": card.internal_note,
            "updated_at": card.updated_at,
        }
        for card in cards
    ]
    readiness = None
    if enrollment:
        readiness = db.scalar(
            select(ReadinessScore)
            .where(ReadinessScore.enrollment_id == enrollment.id)
            .order_by(ReadinessScore.computed_at.desc())
            .limit(1)
        )
    if readiness and readiness.score is not None:
        status = "READY" if readiness.score >= 75 else "NEEDS_PRACTICE"
        score = float(readiness.score)
    elif enrollment and (completed or mock_attempts or simulator_completed):
        status = "IN_PROGRESS"
        score = None
    elif skills:
        status = "NEEDS_PRACTICE"
        score = None
    else:
        status = "NOT_STARTED"
        score = None
    upcoming = []
    if remaining > 0:
        upcoming.append(f"Complete {remaining} remaining practical lesson(s)")
    if enrollment and simulator_required - simulator_completed > 0:
        upcoming.append(
            f"Complete {simulator_required - simulator_completed} remaining simulator session(s)"
        )
    if weak:
        upcoming.append("Practise weak skills: " + ", ".join(weak))
    return {
        "learner_id": learner.id,
        "learner_name": learner.full_name,
        "enrollment_id": enrollment.id if enrollment else None,
        "package_id": enrollment.package_id if enrollment else None,
        "package_name": package.name if package else None,
        "total_allocated_lessons": total,
        "completed_lessons": completed,
        "remaining_lessons": remaining,
        "cancelled_lessons": cancelled,
        "practical_progress_percentage": round(practical, 2),
        "theory_progress_percentage": round(theory, 2),
        "simulator_progress_percentage": round(simulator, 2),
        "skill_performance": skills,
        "recent_assessments": recent,
        "weak_skills": weak,
        "upcoming_requirements": upcoming,
        "readiness_status": status,
        "readiness_score": score,
        "readiness_missing_inputs": readiness.missing_inputs if readiness else [],
    }
