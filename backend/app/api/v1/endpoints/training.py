from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import (
    STAFF,
    get_current_user,
    learner_access,
    require_roles,
)
from app.models import (
    Learner,
    Lesson,
    LessonScorecard,
    MockTestAttempt,
    Reservation,
    SimulatorSession,
    User,
)
from app.models.identity import UserRole
from app.models.training import SessionStatus
from app.schemas.scorecards import AssessmentIn, SessionReportIn, SessionReportOut
from app.schemas.training import (
    ProgressOut,
    SimulatorProgressOut,
    TheoryHistoryOut,
    TrainingAssessmentOut,
    TrainingHistoryItem,
)
from app.services.events import record
from app.services.training_progress import (
    active_enrollment,
    instructor_for_lesson,
    progress,
    valid_lesson_for_assessment,
)

router = APIRouter(tags=["training"])
LOGGED_IN = [Depends(get_current_user)]


@router.post("/training/assessments", status_code=201)
def create_assessment(
    body: AssessmentIn,
    user: User = Depends(require_roles(UserRole.INSTRUCTOR)),
    db: Session = Depends(get_db),
) -> TrainingAssessmentOut:
    lesson = valid_lesson_for_assessment(db, body.lesson_id, user)
    existing = db.scalar(
        select(LessonScorecard).where(LessonScorecard.lesson_id == lesson.id)
    )
    if existing is not None:
        raise AppException(409, "An assessment already exists for this lesson.")
    scorecard = LessonScorecard(
        lesson_id=lesson.id,
        skill_ratings=body.model_dump()["skill_ratings"],
        public_note=body.public_note,
        internal_note=body.internal_note,
    )
    db.add(scorecard)
    db.flush()
    # The lesson summaries job tells the learner.
    record(
        db,
        user,
        "training.assessment.created",
        scorecard,
        {"lesson_id": str(lesson.id), "skill_ratings": scorecard.skill_ratings},
    )
    db.commit()
    return TrainingAssessmentOut.model_validate(scorecard)


@router.get("/training/assessments/{assessment_id}")
def get_assessment(
    assessment_id: UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TrainingAssessmentOut:
    scorecard = db.get(LessonScorecard, assessment_id)
    if scorecard is None:
        raise AppException(404, "Assessment not found.")
    lesson = db.get_one(Lesson, scorecard.lesson_id)
    if user.role == UserRole.LEARNER:
        learner = db.scalar(select(Learner).where(Learner.user_id == user.id))
        if learner is None or lesson.learner_id != learner.id:
            raise AppException(403, "You do not have access to this assessment.")
        scorecard.internal_note = None
    elif user.role == UserRole.PARENT:
        raise AppException(403, "Parents must use authorized learner progress views.")
    elif user.role == UserRole.INSTRUCTOR:
        instructor_for_lesson(db, user, lesson)
    return TrainingAssessmentOut.model_validate(scorecard)


@router.patch("/training/assessments/{assessment_id}")
def update_assessment(
    assessment_id: UUID,
    body: AssessmentIn,
    user: User = Depends(require_roles(UserRole.INSTRUCTOR)),
    db: Session = Depends(get_db),
) -> TrainingAssessmentOut:
    scorecard = db.get(LessonScorecard, assessment_id)
    if scorecard is None:
        raise AppException(404, "Assessment not found.")
    lesson = valid_lesson_for_assessment(db, scorecard.lesson_id, user)
    if body.lesson_id != lesson.id:
        raise AppException(409, "An assessment cannot be moved to another lesson.")
    scorecard.skill_ratings = body.model_dump()["skill_ratings"]
    scorecard.public_note = body.public_note
    scorecard.internal_note = body.internal_note
    db.flush()
    record(
        db,
        user,
        "training.assessment.updated",
        scorecard,
        {"lesson_id": str(lesson.id), "skill_ratings": scorecard.skill_ratings},
    )
    db.commit()
    return TrainingAssessmentOut.model_validate(scorecard)


@router.post("/bookings/{booking_id}/session-report", status_code=201)
@router.put("/lessons/{lesson_id}/session-report", status_code=200)
def submit_session_report(
    booking_id: UUID | None = None,
    lesson_id: UUID | None = None,
    body: SessionReportIn = None,
    user: User = Depends(require_roles(UserRole.INSTRUCTOR)),
    db: Session = Depends(get_db),
) -> SessionReportOut:
    target_id = booking_id or lesson_id
    if target_id is None:
        raise AppException(422, "A lesson or booking identifier is required.")
    lesson = db.scalar(select(Lesson).where(Lesson.id == target_id))
    if lesson is None:
        reservation = db.get(Reservation, target_id)
        lesson = (
            db.scalar(select(Lesson).where(Lesson.reservation_id == reservation.id))
            if reservation is not None
            else None
        )
    if lesson is None:
        raise AppException(404, "Booking not found.")
    if lesson.status not in (SessionStatus.IN_PROGRESS, SessionStatus.COMPLETED):
        raise AppException(409, "Only an eligible session can receive a report.")
    instructor_for_lesson(db, user, lesson)
    scorecard = db.scalar(
        select(LessonScorecard).where(LessonScorecard.lesson_id == lesson.id)
    )
    if scorecard is not None:
        raise AppException(409, "A session report already exists for this booking.")
    report_details = body.model_dump(
        exclude={"skill_ratings", "session_summary"}, exclude_none=True
    )
    internal_lines = [
        f"{key.replace('_', ' ')}: {value}"
        for key, value in report_details.items()
        if value
    ]
    scorecard = LessonScorecard(
        lesson_id=lesson.id,
        skill_ratings=body.skill_ratings,
        public_note=body.session_summary,
        internal_note="\n".join(internal_lines) if internal_lines else None,
    )
    db.add(scorecard)
    db.flush()
    # The lesson summaries job tells the learner.
    record(
        db,
        user,
        "training.session_report.submitted",
        scorecard,
        {"lesson_id": str(lesson.id)},
    )
    db.commit()
    return SessionReportOut.model_validate(scorecard)


@router.get("/bookings/{booking_id}/session-report")
def get_session_report(
    booking_id: UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SessionReportOut:
    reservation = db.get(Reservation, booking_id)
    lesson = (
        db.scalar(select(Lesson).where(Lesson.reservation_id == reservation.id))
        if reservation
        else db.get(Lesson, booking_id)
    )
    if lesson is None:
        raise AppException(404, "Booking not found.")
    if user.role in (UserRole.LEARNER, UserRole.PARENT):
        learner = db.scalar(select(Learner).where(Learner.user_id == user.id))
        if user.role == UserRole.PARENT or learner is None or lesson.learner_id != learner.id:
            raise AppException(403, "You do not have access to this session report.")
    elif user.role == UserRole.INSTRUCTOR:
        instructor_for_lesson(db, user, lesson)
    scorecard = db.scalar(
        select(LessonScorecard).where(LessonScorecard.lesson_id == lesson.id)
    )
    if scorecard is None:
        raise AppException(404, "Session report not found.")
    if user.role in (UserRole.LEARNER, UserRole.PARENT):
        scorecard.internal_note = None
    return SessionReportOut.model_validate(scorecard)


@router.patch("/bookings/{booking_id}/session-report")
def update_session_report(
    booking_id: UUID,
    body: SessionReportIn,
    user: User = Depends(require_roles(UserRole.INSTRUCTOR)),
    db: Session = Depends(get_db),
) -> SessionReportOut:
    reservation = db.get(Reservation, booking_id)
    lesson = (
        db.scalar(select(Lesson).where(Lesson.reservation_id == reservation.id))
        if reservation
        else db.get(Lesson, booking_id)
    )
    if lesson is None:
        raise AppException(404, "Booking not found.")
    instructor_for_lesson(db, user, lesson)
    scorecard = db.scalar(
        select(LessonScorecard).where(LessonScorecard.lesson_id == lesson.id)
    )
    if scorecard is None:
        raise AppException(404, "Session report not found.")
    scorecard.skill_ratings = body.skill_ratings
    scorecard.public_note = body.session_summary
    scorecard.internal_note = "\n".join(
        f"{key}: {value}"
        for key, value in body.model_dump(
            exclude={"skill_ratings", "session_summary"}, exclude_none=True
        ).items()
        if value
    ) or None
    db.flush()
    record(db, user, "training.session_report.updated", scorecard, {})
    db.commit()
    return SessionReportOut.model_validate(scorecard)


@router.get("/learners/{learner_id}/progress")
def learner_progress(
    learner: Learner = Depends(learner_access(*STAFF, UserRole.INSTRUCTOR, UserRole.LEARNER, UserRole.PARENT)),
    enrollment_id: UUID | None = None,
    db: Session = Depends(get_db),
) -> ProgressOut:
    return ProgressOut.model_validate(progress(db, learner, enrollment_id))


@router.get("/learners/{learner_id}/skills")
def learner_skills(
    learner: Learner = Depends(learner_access(*STAFF, UserRole.INSTRUCTOR, UserRole.LEARNER)),
    enrollment_id: UUID | None = None,
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    from app.services.training_progress import skill_performance

    enrollment = active_enrollment(db, learner.id, enrollment_id)
    return skill_performance(db, enrollment.id if enrollment else None, learner.id)


@router.get("/learners/{learner_id}/training-history")
def training_history(
    learner: Learner = Depends(learner_access(*STAFF, UserRole.INSTRUCTOR, UserRole.LEARNER)),
    db: Session = Depends(get_db),
) -> list[TrainingHistoryItem]:
    rows = db.execute(
        select(Lesson, Reservation, LessonScorecard)
        .join(Reservation, Reservation.id == Lesson.reservation_id)
        .outerjoin(LessonScorecard, LessonScorecard.lesson_id == Lesson.id)
        .where(Lesson.learner_id == learner.id)
        .order_by(Reservation.start_at.desc())
        .limit(100)
    ).all()
    return [
        TrainingHistoryItem(
            lesson_id=lesson.id,
            reservation_id=reservation.id,
            status=lesson.status.value,
            start_at=reservation.start_at,
            end_at=reservation.end_at,
            skill_ratings=scorecard.skill_ratings if scorecard else {},
            public_note=scorecard.public_note if scorecard else None,
        )
        for lesson, reservation, scorecard in rows
    ]


@router.get("/learners/{learner_id}/readiness")
def learner_readiness(
    learner: Learner = Depends(learner_access(*STAFF, UserRole.INSTRUCTOR, UserRole.LEARNER)),
    enrollment_id: UUID | None = None,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return progress(db, learner, enrollment_id)


@router.get("/learners/{learner_id}/theory-history")
def theory_history(
    learner: Learner = Depends(learner_access(*STAFF, UserRole.INSTRUCTOR, UserRole.LEARNER)),
    db: Session = Depends(get_db),
) -> TheoryHistoryOut:
    attempts = db.scalars(
        select(MockTestAttempt)
        .where(MockTestAttempt.learner_id == learner.id)
        .order_by(MockTestAttempt.attempted_at.desc())
    ).all()
    return TheoryHistoryOut(
        learner_id=learner.id,
        attempts=[
            {
                "attempt_id": str(attempt.id),
                "correct_answers": attempt.correct_answers,
                "total_questions": attempt.total_questions,
                "percentage": round(100 * attempt.correct_answers / attempt.total_questions, 2),
                "passed": attempt.passed,
                "attempted_at": attempt.attempted_at,
            }
            for attempt in attempts
        ],
        passed_attempts=sum(1 for attempt in attempts if attempt.passed),
        failed_attempts=sum(1 for attempt in attempts if not attempt.passed),
    )


@router.get("/learners/{learner_id}/simulator-progress")
def simulator_progress(
    learner: Learner = Depends(learner_access(*STAFF, UserRole.INSTRUCTOR, UserRole.LEARNER)),
    enrollment_id: UUID | None = None,
    db: Session = Depends(get_db),
) -> SimulatorProgressOut:
    enrollment = active_enrollment(db, learner.id, enrollment_id)
    required = enrollment.simulator_quota if enrollment else 0
    completed = db.scalar(
        select(func.count(SimulatorSession.id))
        .where(
            SimulatorSession.enrollment_id == enrollment.id,
            SimulatorSession.status == SessionStatus.COMPLETED,
        )
    ) if enrollment else 0
    completed = completed or 0
    remaining = max(0, required - completed)
    percentage = 100.0 * completed / required if required else (100.0 if enrollment else 0.0)
    return SimulatorProgressOut(
        learner_id=learner.id,
        enrollment_id=enrollment.id if enrollment else None,
        required_sessions=required,
        completed_sessions=completed,
        remaining_sessions=remaining,
        progress_percentage=round(percentage, 2),
    )


@router.post("/theory/questions", status_code=503, dependencies=LOGGED_IN)
def theory_questions_unavailable() -> None:
    raise AppException(
        503,
        "Theory question-bank schema is not available.",
        code="THEORY_SCHEMA_UNAVAILABLE",
    )


@router.patch("/theory/questions/{question_id}", status_code=503, dependencies=LOGGED_IN)
def theory_question_update_unavailable(question_id: UUID) -> None:
    raise AppException(
        503,
        "Theory question-bank schema is not available.",
        code="THEORY_SCHEMA_UNAVAILABLE",
    )


@router.post("/theory/exams", status_code=503, dependencies=LOGGED_IN)
def theory_exams_unavailable() -> None:
    raise AppException(
        503,
        "Theory examination schema is not available.",
        code="THEORY_SCHEMA_UNAVAILABLE",
    )


@router.get("/theory/exams", status_code=503, dependencies=LOGGED_IN)
def list_theory_exams_unavailable() -> None:
    raise AppException(
        503,
        "Theory examination schema is not available.",
        code="THEORY_SCHEMA_UNAVAILABLE",
    )


@router.get("/theory/exams/{exam_id}", status_code=503, dependencies=LOGGED_IN)
def get_theory_exam_unavailable(exam_id: UUID) -> None:
    raise AppException(
        503,
        "Theory examination schema is not available.",
        code="THEORY_SCHEMA_UNAVAILABLE",
    )


@router.post("/theory/exams/{exam_id}/start", status_code=503, dependencies=LOGGED_IN)
def start_theory_exam_unavailable(exam_id: UUID) -> None:
    raise AppException(
        503,
        "Theory examination attempt schema is not available.",
        code="THEORY_SCHEMA_UNAVAILABLE",
    )


@router.post("/theory/attempts/{attempt_id}/submit", status_code=503, dependencies=LOGGED_IN)
def submit_theory_attempt_unavailable(attempt_id: UUID) -> None:
    raise AppException(
        503,
        "Theory examination attempt schema is not available.",
        code="THEORY_SCHEMA_UNAVAILABLE",
    )


@router.get("/theory/attempts/{attempt_id}/result", status_code=503, dependencies=LOGGED_IN)
def theory_attempt_result_unavailable(attempt_id: UUID) -> None:
    raise AppException(
        503,
        "Theory examination attempt schema is not available.",
        code="THEORY_SCHEMA_UNAVAILABLE",
    )


@router.post("/simulator/bookings/{booking_id}/results", status_code=503, dependencies=LOGGED_IN)
def simulator_result_unavailable(booking_id: UUID) -> None:
    raise AppException(
        503,
        "Simulator exercise-result schema is not available.",
        code="SIMULATOR_RESULT_SCHEMA_UNAVAILABLE",
    )


@router.get("/simulator/bookings/{booking_id}/results", status_code=503, dependencies=LOGGED_IN)
def get_simulator_result_unavailable(booking_id: UUID) -> None:
    raise AppException(
        503,
        "Simulator exercise-result schema is not available.",
        code="SIMULATOR_RESULT_SCHEMA_UNAVAILABLE",
    )


@router.post("/training/attendance", status_code=503, dependencies=LOGGED_IN)
def attendance_create_unavailable() -> None:
    raise AppException(
        503,
        "Training attendance schema is not available.",
        code="ATTENDANCE_SCHEMA_UNAVAILABLE",
    )


@router.get("/learners/{learner_id}/attendance", status_code=503, dependencies=LOGGED_IN)
def attendance_get_unavailable(learner_id: UUID) -> None:
    raise AppException(
        503,
        "Training attendance schema is not available.",
        code="ATTENDANCE_SCHEMA_UNAVAILABLE",
    )
