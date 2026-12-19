from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import (
    STAFF,
    get_current_user,
    require_roles,
    require_staff,
    visible_learners,
)
from app.models import (
    Learner,
    MockTestAttempt,
    TheoryAttempt,
    TheoryExam,
    TheoryExamQuestion,
    TheoryQuestion,
    User,
)
from app.models.identity import UserRole
from app.schemas.theory import (
    AttemptOut,
    AttemptQuestion,
    AttemptSubmit,
    ExamCreate,
    ExamDetailOut,
    ExamOut,
    QuestionCreate,
    QuestionOut,
    QuestionUpdate,
    ResultOut,
)
from app.services.events import record

router = APIRouter(prefix="/theory", tags=["theory"])

SEES_ANSWERS = (*STAFF, UserRole.INSTRUCTOR)


def _flush_unique(db: Session, message: str) -> None:
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppException(409, message) from exc


def _exam(db: Session, exam_id: UUID) -> TheoryExam:
    if (exam := db.get(TheoryExam, exam_id)) is None:
        raise AppException(404, "Exam not found.")
    return exam


def _questions(db: Session, exam_id: UUID) -> Sequence[TheoryQuestion]:
    return db.scalars(
        select(TheoryQuestion)
        .join(TheoryExamQuestion, TheoryExamQuestion.question_id == TheoryQuestion.id)
        .where(TheoryExamQuestion.exam_id == exam_id)
        .order_by(TheoryExamQuestion.position)
    ).all()


def _exam_out(db: Session, exam: TheoryExam) -> ExamDetailOut:
    questions = [QuestionOut.model_validate(q) for q in _questions(db, exam.id)]
    return ExamDetailOut(
        id=exam.id,
        title=exam.title,
        duration_min=exam.duration_min,
        pass_percent=exam.pass_percent,
        question_count=len(questions),
        questions=questions,
    )


@router.post("/questions", status_code=201, summary="Add a question to the bank")
def create_question(
    body: QuestionCreate,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> QuestionOut:
    question = TheoryQuestion(**body.model_dump())
    db.add(question)
    _flush_unique(db, "This question is already in the bank.")
    record(db, user, "theory_question.created", question)
    db.commit()
    return question


@router.get("/questions", summary="The question bank, with answers")
def list_questions(
    topic: str | None = None,
    active_only: bool = True,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(require_roles(*SEES_ANSWERS)),
    db: Session = Depends(get_db),
) -> list[QuestionOut]:
    questions = select(TheoryQuestion).order_by(
        TheoryQuestion.topic, TheoryQuestion.question
    )
    if topic is not None:
        questions = questions.where(TheoryQuestion.topic == topic)
    if active_only:
        questions = questions.where(TheoryQuestion.is_active)
    return db.scalars(questions.limit(limit).offset(offset)).all()


@router.patch("/questions/{question_id}", summary="Correct or retire a question")
def update_question(
    question_id: UUID,
    body: QuestionUpdate,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> QuestionOut:
    question = db.get(TheoryQuestion, question_id, with_for_update=True)
    if question is None:
        raise AppException(404, "Question not found.")
    changes = body.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(question, field, value)
    _flush_unique(db, "This question is already in the bank.")
    record(db, user, "theory_question.updated", question, {"fields": sorted(changes)})
    db.commit()
    return question


@router.post("/exams", status_code=201, summary="Make an exam from the question bank")
def create_exam(
    body: ExamCreate,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> ExamDetailOut:
    usable = db.scalar(
        select(func.count()).where(
            TheoryQuestion.id.in_(body.question_ids), TheoryQuestion.is_active
        )
    )
    if usable != len(body.question_ids):
        raise AppException(422, "Some questions do not exist or are retired.")
    exam = TheoryExam(**body.model_dump(exclude={"question_ids"}))
    db.add(exam)
    _flush_unique(db, "An exam with this title already exists.")
    db.add_all(
        TheoryExamQuestion(exam_id=exam.id, question_id=question_id, position=position)
        for position, question_id in enumerate(body.question_ids)
    )
    record(db, user, "theory_exam.created", exam, {"questions": usable})
    db.commit()
    return _exam_out(db, exam)


@router.get("/exams", summary="Exams that can be taken")
def list_exams(
    _: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[ExamOut]:
    count = (
        select(func.count())
        .where(TheoryExamQuestion.exam_id == TheoryExam.id)
        .scalar_subquery()
        .label("question_count")
    )
    rows = db.execute(
        select(
            TheoryExam.id,
            TheoryExam.title,
            TheoryExam.duration_min,
            TheoryExam.pass_percent,
            count,
        ).order_by(TheoryExam.title)
    )
    return [ExamOut.model_validate(row) for row in rows]


@router.get("/exams/{exam_id}", summary="One exam. Only teachers see its questions")
def get_exam(
    exam_id: UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExamDetailOut:
    out = _exam_out(db, _exam(db, exam_id))
    if user.role not in SEES_ANSWERS:
        out.questions = None
    return out


def _own_learner(db: Session, user: User) -> Learner:
    # Locked, so a double click cannot start or hand in twice.
    learner = db.scalar(
        select(Learner).where(Learner.user_id == user.id).with_for_update()
    )
    if learner is None:
        raise AppException(403, "Your login has no learner profile.")
    return learner


@router.post(
    "/exams/{exam_id}/start",
    status_code=201,
    summary="Start an exam, or continue the one that is still running",
)
def start_exam(
    exam_id: UUID,
    user: User = Depends(require_roles(UserRole.LEARNER)),
    db: Session = Depends(get_db),
) -> AttemptOut:
    learner = _own_learner(db, user)
    exam = _exam(db, exam_id)
    now = datetime.now(UTC)
    attempt = db.scalar(
        select(TheoryAttempt).where(
            TheoryAttempt.exam_id == exam.id,
            TheoryAttempt.learner_id == learner.id,
            TheoryAttempt.mock_test_attempt_id.is_(None),
            TheoryAttempt.expires_at > now,
        )
    )
    if attempt is None:
        attempt = TheoryAttempt(
            exam_id=exam.id,
            learner_id=learner.id,
            started_at=now,
            expires_at=now + timedelta(minutes=exam.duration_min),
        )
        db.add(attempt)
        db.flush()
        record(db, user, "theory_attempt.started", attempt)
        db.commit()
    return AttemptOut(
        id=attempt.id,
        exam_id=exam.id,
        started_at=attempt.started_at,
        expires_at=attempt.expires_at,
        questions=[AttemptQuestion.model_validate(q) for q in _questions(db, exam.id)],
    )


def _result(attempt: TheoryAttempt, score: MockTestAttempt) -> ResultOut:
    return ResultOut(
        attempt_id=attempt.id,
        exam_id=attempt.exam_id,
        learner_id=attempt.learner_id,
        correct_answers=score.correct_answers,
        total_questions=score.total_questions,
        percentage=round(100 * score.correct_answers / score.total_questions, 2),
        passed=score.passed,
        submitted_at=score.attempted_at,
        answers=attempt.answers,
    )


@router.post("/attempts/{attempt_id}/submit", summary="Hand in the answers, once")
def submit_attempt(
    attempt_id: UUID,
    body: AttemptSubmit,
    user: User = Depends(require_roles(UserRole.LEARNER)),
    db: Session = Depends(get_db),
) -> ResultOut:
    learner = _own_learner(db, user)
    attempt = db.get(TheoryAttempt, attempt_id)
    if attempt is None or attempt.learner_id != learner.id:
        raise AppException(404, "Attempt not found.")
    if attempt.mock_test_attempt_id is not None:
        raise AppException(409, "These answers were already handed in.")
    now = datetime.now(UTC)
    if attempt.expires_at <= now:
        raise AppException(410, "The time for this exam is over. Start it again.")
    questions = _questions(db, attempt.exam_id)
    options = {question.id: len(question.options) for question in questions}
    if any(chosen >= options.get(key, 0) for key, chosen in body.answers.items()):
        raise AppException(422, "An answer is not for an option in this exam.")

    correct = sum(body.answers.get(q.id) == q.correct_option for q in questions)
    needed = db.get_one(TheoryExam, attempt.exam_id).pass_percent
    score = MockTestAttempt(
        learner_id=learner.id,
        correct_answers=correct,
        total_questions=len(questions),
        passed=100 * correct >= needed * len(questions),
        attempted_at=now,
    )
    db.add(score)
    db.flush()
    attempt.mock_test_attempt_id = score.id
    attempt.answers = [
        {
            "question_id": str(question.id),
            "question": question.question,
            "options": question.options,
            "chosen_option": body.answers.get(question.id),
            "correct_option": question.correct_option,
            "explanation": question.explanation,
        }
        for question in questions
    ]
    record(
        db,
        user,
        "theory_attempt.submitted",
        attempt,
        {"correct": correct, "total": len(questions), "passed": score.passed},
    )
    db.commit()
    return _result(attempt, score)


@router.get("/attempts/{attempt_id}/result", summary="Score and marked answers")
def get_result(
    attempt_id: UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResultOut:
    attempt = db.scalar(
        select(TheoryAttempt).where(
            TheoryAttempt.id == attempt_id,
            TheoryAttempt.learner_id.in_(
                visible_learners(user).with_only_columns(Learner.id)
            ),
        )
    )
    if attempt is None:
        raise AppException(404, "Attempt not found.")
    if attempt.mock_test_attempt_id is None:
        raise AppException(409, "These answers are not handed in yet.")
    return _result(attempt, db.get_one(MockTestAttempt, attempt.mock_test_attempt_id))
