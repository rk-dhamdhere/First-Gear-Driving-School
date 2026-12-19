"""RTO cases and lesson scorecards."""

from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from httpx import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AuditEvent,
    Lesson,
    LessonScorecard,
    Notification,
    ParentLearnerLink,
    Reservation,
    RtoCase,
    User,
)
from app.models.identity import UserRole
from app.models.onboarding import VehicleType
from app.models.training import RtoStatus, SessionStatus
from app.services.automation import SCHOOL_TIMEZONE, run_lesson_summaries, run_licence_alerts
from app.services.policies import add_calendar_months
from tests.conftest import add_user, auth
from tests.test_reservations import (
    API,
    Desk,
    add_instructor,
    add_vehicle,
    book_test,
    desk,  # noqa: F401
    next_wednesday,
)


def today() -> date:
    return datetime.now(SCHOOL_TIMEZONE).date()


class Case:
    def __init__(self, desk: Desk) -> None:
        self.desk = desk
        self.url = f"{API}/learners/{desk.learner.id}/rto-cases"
        self.id = self.start().json()["id"]

    def start(self) -> Response:
        return self.desk.api.post(
            self.url,
            json={"enrollment_id": str(self.desk.enrollment.id)},
            headers=self.desk.headers,
        )

    def licence(self, issued: date, **body: Any) -> Response:
        return self.desk.api.put(
            f"{self.url}/{self.id}/licence",
            json={"issue_date": str(issued)} | body,
            headers=self.desk.headers,
        )

    def car(self, vehicle_id: Any) -> Response:
        return self.desk.api.put(
            f"{self.url}/{self.id}/practice-car",
            json={"vehicle_id": str(vehicle_id)},
            headers=self.desk.headers,
        )

    def result(self, passed: bool) -> Response:
        return self.desk.api.post(
            f"{self.url}/{self.id}/result",
            json={"passed": passed},
            headers=self.desk.headers,
        )


@pytest.fixture
def case(desk: Desk) -> Case:  # noqa: F811
    return Case(desk)


def hold_test(db: Session, case: Case, hours_ago: int) -> None:
    """Pretend the booked test has already been held."""
    row = db.get_one(RtoCase, case.id, populate_existing=True)
    reservation = db.get_one(Reservation, row.rto_duty_reservation_id)
    reservation.start_at = datetime.now(UTC) - timedelta(hours=hours_ago)
    reservation.end_at = reservation.start_at + timedelta(hours=1)
    db.commit()


def test_rto_case_runs_from_documents_to_a_pass_after_one_failure(
    case: Case, db: Session
) -> None:
    desk = case.desk
    assert case.start().status_code == 409
    assert book_test(desk, next_wednesday()).status_code == 409
    assert case.car(desk.car.id).status_code == 200
    assert case.licence(today() - timedelta(days=30)).json()["status"] == "ELIGIBLE"
    assert case.result(True).status_code == 409

    for passed, hours_ago in ((False, 9), (True, 3)):
        assert book_test(desk, next_wednesday()).status_code == 201
        assert case.result(passed).status_code == 409  # Not started yet.
        # The dates and car of a booked test are fixed.
        assert case.licence(today()).status_code == 409
        assert case.car(desk.car.id).status_code == 409
        hold_test(db, case, hours_ago)
        answer = case.result(passed)
        assert answer.json()["status"] == ("PASSED" if passed else "FAILED")
        told = select(Notification.body).where(
            Notification.learner_id == desk.learner.id,
            Notification.idempotency_key.startswith(
                "rto_passed" if passed else "rto_failed"
            ),
        )
        assert len(db.scalars(told).all()) == 1

    assert case.licence(today()).status_code == 409
    assert book_test(desk, next_wednesday()).status_code == 409
    results = db.scalars(
        select(AuditEvent.details["passed"].astext)
        .where(
            AuditEvent.entity_id == case.id,
            AuditEvent.action == "rto_case.result_recorded",
        )
        .order_by(AuditEvent.created_at)
    ).all()
    assert results == ["false", "true"]


@pytest.mark.parametrize(
    ("days_ago", "status", "licence"),
    [(29, "WAITING", "waiting"), (30, "ELIGIBLE", "eligible")],
)
def test_licence_dates_decide_the_status(
    case: Case, days_ago: int, status: str, licence: str
) -> None:
    issued = today() - timedelta(days=days_ago)

    body = case.licence(issued).json()

    assert (body["status"], body["licence"]) == (status, licence)
    assert body["ll_eligibility_date"] == str(issued + timedelta(days=30))
    expiry = add_calendar_months(issued, 6)
    assert body["ll_expiry_date"] == str(expiry)
    assert body["days_until_expiry"] == (expiry - today()).days


def test_impossible_licence_dates_are_refused(case: Case) -> None:
    old = today() - timedelta(days=60)
    assert case.licence(today() + timedelta(days=1)).status_code == 422
    too_short = str(old + timedelta(days=30))
    assert case.licence(old, expiry_date=too_short).status_code == 422
    yesterday = str(today() - timedelta(days=1))
    assert case.licence(old, expiry_date=yesterday).status_code == 422
    assert case.licence(old, expiry_date=str(today())).status_code == 200


def test_practice_car_must_fit_the_package(case: Case, db: Session) -> None:
    scooter = add_vehicle(db, VehicleType.SCOOTER)
    assert case.car(scooter.id).status_code == 409


def test_daily_job_moves_cases_along_and_locks_expired_ones(
    case: Case, db: Session
) -> None:
    case.car(case.desk.car.id)
    case.licence(today() - timedelta(days=29))

    def status_after(day: date) -> RtoStatus:
        noon = datetime(day.year, day.month, day.day, 12, tzinfo=SCHOOL_TIMEZONE)
        run_licence_alerts(db, noon)
        db.commit()
        return db.get_one(RtoCase, case.id, populate_existing=True).status

    expiry = add_calendar_months(today() - timedelta(days=29), 6)
    assert status_after(today()) == RtoStatus.WAITING
    assert status_after(today() + timedelta(days=1)) == RtoStatus.ELIGIBLE
    assert status_after(expiry) == RtoStatus.ELIGIBLE
    assert status_after(expiry + timedelta(days=1)) == RtoStatus.EXPIRED
    assert book_test(case.desk, next_wednesday()).status_code == 409
    # A renewed licence starts a new 30-day wait.
    assert case.licence(today()).json()["status"] == "WAITING"


CARD = {
    "skill_ratings": {"Parking ": 3, "clutch": 5},
    "public_note": "Good clutch control",
    "internal_note": "Very nervous",
}


def taught(desk: Desk, db: Session, status: SessionStatus) -> tuple[Lesson, dict]:  # noqa: F811
    booked = desk.direct(datetime.now(UTC) - timedelta(hours=1))
    lesson = db.scalars(select(Lesson).where(Lesson.reservation_id == booked)).one()
    lesson.status = status
    db.commit()
    return lesson, auth(db.get_one(User, desk.instructor.user_id))


def rate(desk: Desk, lesson: Lesson, headers: dict, **body: Any) -> Response:  # noqa: F811
    url = f"{API}/lessons/{lesson.id}/scorecard"
    return desk.api.put(url, json=CARD | body, headers=headers)


def test_internal_note_is_never_shown_to_learner_or_parent(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    lesson, instructor = taught(desk, db, SessionStatus.COMPLETED)
    parent = add_user(db, UserRole.PARENT)
    db.add(
        ParentLearnerLink(
            parent_user_id=parent.id,
            learner_id=desk.learner.id,
            consent_granted_by_learner=True,
            consent_timestamp=datetime.now(UTC),
        )
    )
    db.commit()
    assert rate(desk, lesson, instructor).status_code == 200

    def read(headers: dict[str, str]) -> Response:
        url = f"{API}/learners/{desk.learner.id}/scorecards"
        return desk.api.get(url, headers=headers)

    for headers in (instructor, desk.headers):
        (card,) = read(headers).json()
        assert card["internal_note"] == "Very nervous"
        assert card["skill_ratings"] == {"parking": 3, "clutch": 5}
    for user in (desk.user, parent):
        answer = read(auth(user))
        assert answer.json()[0]["public_note"] == "Good clutch control"
        assert "internal" not in answer.text and "nervous" not in answer.text
    assert read(auth(add_user(db, UserRole.LEARNER))).status_code == 403
    # Audit rows cannot be deleted, so no notes go there.
    card_id = select(LessonScorecard.id).where(LessonScorecard.lesson_id == lesson.id)
    details = db.scalars(
        select(AuditEvent.details).where(AuditEvent.entity_id.in_(card_id))
    ).all()
    assert len(details) == 1 and "nervous" not in str(details)


def test_only_the_instructor_of_a_started_lesson_can_rate_it(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    lesson, instructor = taught(desk, db, SessionStatus.BOOKED)
    assert rate(desk, lesson, instructor).status_code == 409
    lesson.status = SessionStatus.IN_PROGRESS
    db.commit()

    other = auth(db.get_one(User, add_instructor(db).user_id))
    for headers in (other, desk.headers, auth(desk.user)):
        assert rate(desk, lesson, headers).status_code == 403
    assert rate(desk, lesson, instructor).status_code == 200
    # Saving again replaces it.
    again = rate(desk, lesson, instructor, skill_ratings={"clutch": 4})
    assert again.json()["skill_ratings"] == {"clutch": 4}


@pytest.mark.parametrize("ratings", [{}, {"clutch": 0}, {"clutch": 6}, {" ": 3}])
def test_ratings_are_from_1_to_5(desk: Desk, db: Session, ratings: dict) -> None:  # noqa: F811
    lesson, instructor = taught(desk, db, SessionStatus.COMPLETED)
    answer = rate(desk, lesson, instructor, skill_ratings=ratings)
    assert answer.status_code == 422


def test_lesson_goes_from_code_to_scorecard_to_summary(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    booked = desk.direct(datetime.now(UTC) - timedelta(minutes=5))
    lesson = db.scalars(select(Lesson).where(Lesson.reservation_id == booked)).one()
    instructor = auth(db.get_one(User, desk.instructor.user_id))
    assert rate(desk, lesson, instructor).status_code == 409

    for phase in ("START", "END"):
        url = f"{API}/lessons/{lesson.id}/proofs/{phase}"
        code = desk.api.post(f"{url}/code", headers=auth(desk.user)).json()["code"]
        done = desk.api.post(f"{url}/verify", json={"code": code}, headers=instructor)
        assert done.status_code == 200
        assert rate(desk, lesson, instructor).status_code == 200

    run_lesson_summaries(db, datetime.now(UTC))
    db.commit()
    (body,) = db.scalars(
        select(Notification.body).where(Notification.learner_id == desk.learner.id)
    )
    assert "Good clutch control" in body and "nervous" not in body
    # A finished lesson cannot be cancelled.
    assert desk.act(booked, "cancel", reason="x").status_code == 409


def test_learner_and_parent_never_get_the_internal_note(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    reservation = desk.direct(datetime.now(UTC) - timedelta(hours=1))
    lesson = db.scalars(select(Lesson).where(Lesson.reservation_id == reservation)).one()
    lesson.status = SessionStatus.COMPLETED
    parent = add_user(db, UserRole.PARENT)
    db.add(
        ParentLearnerLink(
            parent_user_id=parent.id,
            learner_id=desk.learner.id,
            consent_granted_by_learner=True,
            consent_timestamp=datetime.now(UTC),
        )
    )
    db.commit()
    teacher = auth(db.get_one(User, desk.instructor.user_id))

    saved = desk.api.post(
        f"{API}/training/assessments",
        json={
            "lesson_id": str(lesson.id),
            "skill_ratings": {"steering": 4},
            "public_note": "Good turns",
            "internal_note": "SECRET",
        },
        headers=teacher,
    )

    assert saved.status_code == 201, saved.text
    report = {"skill_ratings": {"steering": 5}, "session_summary": "Good turns"}
    updated = desk.api.patch(
        f"{API}/bookings/{reservation}/session-report",
        json=report | {"safety_concerns": "SECRET"},
        headers=teacher,
    )
    assert "SECRET" in updated.json()["internal_note"]
    learner_url = f"{API}/learners/{desk.learner.id}"
    for user, path in (
        (desk.user, f"{learner_url}/progress"),
        (parent, f"{learner_url}/progress"),
        (desk.user, f"{learner_url}/readiness"),
        (desk.user, f"{learner_url}/training-history"),
        (desk.user, f"{API}/training/assessments/{saved.json()['id']}"),
        (desk.user, f"{API}/bookings/{reservation}/session-report"),
    ):
        answer = desk.api.get(path, headers=auth(user))
        assert answer.status_code == 200, path
        assert "Good turns" in answer.text and "SECRET" not in answer.text, path
