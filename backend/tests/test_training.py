"""Theory exams, attendance, simulator results, preferences and signature consent."""

from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

from httpx import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AuditEvent,
    LearnerDocument,
    Lesson,
    MockTestAttempt,
    Notification,
    OutboxEvent,
    ParentLearnerLink,
    Reservation,
    TheoryAttempt,
    User,
)
from app.models.identity import UserRole
from app.models.onboarding import DocumentType, VerificationStatus
from app.models.training import SessionStatus
from app.services.automation import SCHOOL_TIMEZONE, run_lesson_reminders
from tests.conftest import add_user, auth
from tests.test_reservations import (
    API,
    Desk,
    add_instructor,
    add_simulator,
    book_simulator,
    desk,  # noqa: F401
    next_wednesday,
)


def linked_parent(db: Session, desk: Desk, consent: bool = True) -> dict[str, str]:  # noqa: F811
    parent = add_user(db, UserRole.PARENT)
    db.add(
        ParentLearnerLink(
            parent_user_id=parent.id,
            learner_id=desk.learner.id,
            consent_granted_by_learner=consent,
            consent_timestamp=datetime.now(UTC) if consent else None,
        )
    )
    db.commit()
    return auth(parent)


def teacher(db: Session, desk: Desk) -> dict[str, str]:  # noqa: F811
    return auth(db.get_one(User, desk.instructor.user_id))


def templates(db: Session, desk: Desk) -> list[str]:  # noqa: F811
    return list(
        db.scalars(
            select(OutboxEvent.payload["template"].astext)
            .join(Notification, Notification.outbox_event_id == OutboxEvent.id)
            .where(Notification.learner_id == desk.learner.id)
        )
    )


class School:
    def __init__(self, desk: Desk) -> None:  # noqa: F811
        self.desk = desk

    def post(self, path: str, body: Any = None, headers=None) -> Response:
        return self.desk.api.post(
            f"{API}/theory/{path}", json=body, headers=headers or self.desk.headers
        )

    def get(self, path: str, headers=None) -> Response:
        return self.desk.api.get(
            f"{API}/theory/{path}", headers=headers or self.desk.headers
        )

    def question(self, correct: int = 1, **body: Any) -> Response:
        return self.post(
            "questions",
            {
                "question": f"What does sign {uuid4()} mean?",
                "topic": "Road signs",
                "options": ["Stop", "Give way", "No entry"],
                "correct_option": correct,
                "explanation": "It is a triangle.",
            }
            | body,
        )

    def exam(self, questions: int = 2, **body: Any) -> dict[str, Any]:
        ids = [self.question().json()["id"] for _ in range(questions)]
        answer = self.post(
            "exams",
            {
                "title": f"Exam {uuid4()}",
                "duration_min": 10,
                "pass_percent": 50,
                "question_ids": ids,
            }
            | body,
        )
        assert answer.status_code == 201, answer.text
        return answer.json()


def test_theory_exam_is_taken_marked_and_counts_as_a_mock_test(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    school, own = School(desk), auth(desk.user)
    exam = school.exam()
    assert exam["question_count"] == 2
    # The learner sees the exam, but no answers before handing in.
    assert school.get(f"exams/{exam['id']}", own).json()["questions"] is None
    started = school.post(f"exams/{exam['id']}/start", headers=own)
    assert started.status_code == 201
    assert "correct_option" not in started.text and "explanation" not in started.text
    attempt = started.json()
    again = school.post(f"exams/{exam['id']}/start", headers=own).json()
    assert again["id"] == attempt["id"]
    result_url = f"attempts/{attempt['id']}/result"
    assert school.get(result_url, own).status_code == 409

    submit = f"attempts/{attempt['id']}/submit"
    first = attempt["questions"][0]["id"]
    for wrong in ({first: 3}, {str(uuid4()): 0}):
        assert school.post(submit, {"answers": wrong}, own).status_code == 422
    handed_in = school.post(submit, {"answers": {first: 1}}, own)
    assert handed_in.status_code == 200
    result = handed_in.json()
    assert (result["correct_answers"], result["total_questions"]) == (1, 2)
    assert (result["percentage"], result["passed"]) == (50.0, True)
    assert [a["chosen_option"] for a in result["answers"]] == [1, None]
    assert school.post(submit, {"answers": {}}, own).status_code == 409

    # A later correction of the question does not change this result.
    change = {"options": ["A", "B"], "correct_option": 0}
    url = f"{API}/theory/questions/{first}"
    assert desk.api.patch(url, json=change, headers=desk.headers).status_code == 200
    assert school.get(result_url, own).json() == result

    score = db.scalars(
        select(MockTestAttempt).where(MockTestAttempt.learner_id == desk.learner.id)
    ).one()
    assert (score.correct_answers, score.passed) == (1, True)
    actions = db.scalars(
        select(AuditEvent.action).where(AuditEvent.entity_id == UUID(attempt["id"]))
    ).all()
    assert sorted(actions) == ["theory_attempt.started", "theory_attempt.submitted"]


def test_theory_results_are_private_and_writing_is_for_staff(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    school, own = School(desk), auth(desk.user)
    exam = school.exam()
    attempt = school.post(f"exams/{exam['id']}/start", headers=own).json()
    school.post(f"attempts/{attempt['id']}/submit", {"answers": {}}, own)
    url = f"attempts/{attempt['id']}/result"
    stranger = auth(add_user(db, UserRole.LEARNER))

    assert school.get(url, linked_parent(db, desk)).status_code == 200
    assert school.get(url).status_code == 200
    assert school.get(url, linked_parent(db, desk, consent=False)).status_code == 404
    assert school.get(url, stranger).status_code == 404
    assert school.get(url, auth(add_user(db, UserRole.INSTRUCTOR))).status_code == 404
    submit = f"attempts/{attempt['id']}/submit"
    assert school.post(submit, {"answers": {}}, stranger).status_code == 403

    instructor = teacher(db, desk)
    assert school.get("questions", instructor).status_code == 200
    for headers in (own, linked_parent(db, desk), instructor):
        assert school.post("questions", {}, headers).status_code == 403
        assert school.post("exams", {}, headers).status_code == 403
    assert school.get("questions", own).status_code == 403
    assert school.post(f"exams/{exam['id']}/start").status_code == 403
    assert desk.api.get(f"{API}/theory/exams").status_code == 401


def test_bad_questions_and_late_answers_are_refused(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    school, own = School(desk), auth(desk.user)
    question = school.question().json()
    assert school.question(question=question["question"]).status_code == 409
    assert school.question(correct=3).status_code == 422
    assert school.question(options=["Same", "Same", "Other"]).status_code == 422
    url = f"{API}/theory/questions/{question['id']}"
    for body, status in (
        ({"correct_option": 0}, 422),
        ({"question": None}, 422),
        ({"is_active": False}, 200),
    ):
        assert desk.api.patch(url, json=body, headers=desk.headers).status_code == status
    retired = school.post(
        "exams",
        {
            "title": "Retired",
            "duration_min": 5,
            "pass_percent": 60,
            "question_ids": [question["id"]],
        },
    )
    assert retired.status_code == 422

    exam = school.exam()
    attempt = school.post(f"exams/{exam['id']}/start", headers=own).json()
    row = db.get_one(TheoryAttempt, UUID(attempt["id"]))
    row.expires_at = datetime.now(UTC)
    db.commit()
    late = school.post(f"attempts/{attempt['id']}/submit", {"answers": {}}, own)
    assert late.status_code == 410
    fresh = school.post(f"exams/{exam['id']}/start", headers=own).json()
    assert fresh["id"] != attempt["id"]


def mark(desk: Desk, status: str, headers=None, **body: Any) -> Response:  # noqa: F811
    return desk.api.post(
        f"{API}/training/attendance",
        json={"status": status} | body,
        headers=headers or desk.headers,
    )


def test_an_absence_uses_up_the_lesson_until_it_is_corrected(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    booking = desk.direct(datetime.now(UTC) - timedelta(minutes=20))
    by_teacher = teacher(db, desk)
    quota_url = f"{API}/enrollments/{desk.enrollment.id}/quota"

    def lesson() -> tuple[SessionStatus, int]:
        row = db.scalars(
            select(Lesson)
            .where(Lesson.reservation_id == UUID(booking))
            .execution_options(populate_existing=True)
        ).one()
        quota = desk.api.get(quota_url, headers=desk.headers).json()
        return row.status, quota["remaining_lessons"]

    absent = mark(desk, "ABSENT", by_teacher, booking_id=booking, reason="No answer")
    assert absent.status_code == 201, absent.text
    assert absent.json()["session_type"] == "LESSON"
    assert lesson() == (SessionStatus.NO_SHOW, 19)
    mark(desk, "ABSENT", booking_id=booking)
    assert templates(db, desk).count("attendance_absent") == 1

    present = mark(desk, "PRESENT", booking_id=booking).json()
    assert present["id"] == absent.json()["id"]
    assert lesson() == (SessionStatus.BOOKED, 20)

    url = f"{API}/learners/{desk.learner.id}/attendance"
    for headers in (auth(desk.user), linked_parent(db, desk), by_teacher):
        rows = desk.api.get(url, headers=headers).json()
        assert [row["status"] for row in rows] == ["PRESENT"]
    for headers in (
        linked_parent(db, desk, consent=False),
        auth(add_user(db, UserRole.LEARNER)),
    ):
        assert desk.api.get(url, headers=headers).status_code == 403


def test_attendance_is_marked_by_the_right_person_at_the_right_time(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    past = desk.direct(datetime.now(UTC) - timedelta(hours=1))
    coming = desk.book(next_wednesday()).json()["id"]
    other_teacher = auth(db.get_one(User, add_instructor(db).user_id))

    assert mark(desk, "PRESENT", other_teacher, booking_id=past).status_code == 403
    assert mark(desk, "PRESENT", auth(desk.user), booking_id=past).status_code == 403
    assert mark(desk, "PRESENT", booking_id=coming).status_code == 409
    assert mark(desk, "PRESENT", booking_id=str(uuid4())).status_code == 404
    assert mark(desk, "PRESENT").status_code == 422

    today = datetime.now(SCHOOL_TIMEZONE).date()
    theory = {"learner_id": str(desk.learner.id), "session_date": str(today)}
    assert mark(desk, "PRESENT", booking_id=past, **theory).status_code == 422
    first = mark(desk, "PRESENT", **theory).json()
    assert first["session_type"] == "THEORY_CLASS"
    assert mark(desk, "ABSENT", **theory).json()["id"] == first["id"]
    tomorrow = theory | {"session_date": str(today + timedelta(days=1))}
    assert mark(desk, "PRESENT", **tomorrow).status_code == 409


def test_simulator_results_show_in_the_learners_progress(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    booking = book_simulator(desk, add_simulator(db), next_wednesday()).json()["id"]
    url = f"{API}/simulator/bookings/{booking}/results"

    def save(scores: dict[str, Any], headers=None) -> Response:
        body = {"scores": scores, "feedback": "Smoother clutch"}
        return desk.api.post(url, json=body, headers=headers or desk.headers)

    assert save({"Clutch": 60}).status_code == 409
    reservation = db.get_one(Reservation, UUID(booking))
    reservation.start_at = datetime.now(UTC)
    reservation.end_at = reservation.start_at + timedelta(minutes=30)
    db.commit()
    assert desk.act(booking, "start").status_code == 200
    assert desk.api.get(url, headers=desk.headers).status_code == 404

    assert save({"Clutch": 101}).status_code == 422
    assert save({}).status_code == 422
    assert save({"Clutch": 60}, auth(desk.user)).status_code == 403
    assert save({"Clutch": 60, "Hazards": 81}).json()["average_score"] == 70.5
    assert save({"Clutch": 80}).json()["scores"] == {"Clutch": 80}
    assert templates(db, desk).count("simulator_result") == 1

    for headers in (auth(desk.user), linked_parent(db, desk)):
        assert desk.api.get(url, headers=headers).json()["average_score"] == 80
    stranger = auth(add_user(db, UserRole.PARENT))
    assert desk.api.get(url, headers=stranger).status_code == 403
    progress = desk.api.get(
        f"{API}/learners/{desk.learner.id}/simulator-progress", headers=desk.headers
    ).json()
    assert progress["average_performance_score"] == 80
    assert progress["recent_performance"][0]["booking_id"] == booking


def test_only_optional_messages_can_be_switched_off(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    url, own = f"{API}/notifications/preferences", auth(desk.user)
    everything = {"lesson_reminders": True, "progress_updates": True}
    assert desk.api.get(url, headers=own).json() == everything
    quiet = everything | {"lesson_reminders": False}
    for _ in range(2):
        assert desk.api.put(url, json=quiet, headers=own).json() == quiet
    assert desk.api.get(url, headers=own).json() == quiet
    assert desk.api.get(url, headers=desk.headers).json() == everything
    assert desk.api.put(url, json={"payments": False}, headers=own).status_code == 422

    start = next_wednesday()
    assert desk.book(start).status_code == 201
    day_before = start - timedelta(days=1)
    run_lesson_reminders(db, day_before)
    # The reminder is optional, the confirmation is not.
    assert templates(db, desk) == ["booking_confirmed"]

    desk.api.put(url, json=everything, headers=own)
    db.expire_all()
    run_lesson_reminders(db, day_before)
    assert "lesson_reminder" in templates(db, desk)


def test_signature_consent_is_kept_with_its_own_document(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    def document(learner_id: UUID, kind: DocumentType) -> LearnerDocument:
        row = LearnerDocument(
            learner_id=learner_id, document_type=kind, object_key=str(uuid4())
        )
        db.add(row)
        db.commit()
        return row

    def sign(headers: dict[str, str], **body: Any) -> Response:
        return desk.api.post(
            f"{API}/learners/{desk.learner.id}/signature",
            json={"consent": True, "purpose": "Training terms"} | body,
            headers=headers,
        )

    own = auth(desk.user)
    signature = document(desk.learner.id, DocumentType.E_SIGNATURE)
    signed = sign(own, document_id=str(signature.id))
    assert signed.status_code == 201
    assert signed.json()["document_id"] == str(signature.id)
    audited = select(AuditEvent.action).where(
        AuditEvent.entity_id == UUID(signed.json()["id"])
    )
    assert db.scalars(audited).all() == ["signature_consent.captured"]

    other = Desk(desk.api, db, desk.headers)
    for wrong in (
        document(other.learner.id, DocumentType.E_SIGNATURE),
        document(desk.learner.id, DocumentType.PHOTO),
    ):
        assert sign(own, document_id=str(wrong.id)).status_code == 404
    reviewer = add_user(db, UserRole.OFFICER)
    signature.status = VerificationStatus.REJECTED
    signature.reviewed_by_user_id = reviewer.id
    signature.reviewed_at = datetime.now(UTC)
    db.commit()
    assert sign(own, document_id=str(signature.id)).status_code == 409
    assert sign(own, consent=False).status_code == 422
    assert sign(auth(other.user)).status_code == 404
