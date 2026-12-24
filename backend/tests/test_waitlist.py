"""A cancelled lesson's slot goes to one waiting learner at a time."""

import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import SessionLocal
from app.main import app
from app.models import (
    Enrollment,
    Learner,
    Notification,
    Reservation,
    WaitlistEntry,
    WaitlistOffer,
)
from app.models.identity import UserRole
from app.services import outbox
from app.services.waitlist import offer_freed_slots
from tests.conftest import add_learner, add_user, auth
from tests.test_reservations import (
    API,
    Desk,
    desk,  # noqa: F401
    enroll,
    next_wednesday,
)

WORKFLOWS = Path(__file__).parents[2] / "automation" / "n8n"


class Waiting:
    """A learner on the waitlist for 7 to 11 AM."""

    def __init__(self, desk: Desk, code: str = "CAR_LEARNER", **body: Any) -> None:
        self.desk = desk
        user = add_user(desk.db, UserRole.LEARNER)
        self.headers = auth(user)
        self.learner: Learner = add_learner(desk.db, user)
        self.enrollment: Enrollment = enroll(desk.db, self.learner, code)
        self.url = f"{API}/learners/{self.learner.id}/waitlist"
        self.joined = self.join(**body)

    def join(self, **body: Any) -> Response:
        times = {"from_time": "07:00", "to_time": "11:00"}
        enrollment = {"enrollment_id": str(self.enrollment.id)}
        return self.desk.api.post(
            self.url, json=enrollment | times | body, headers=self.headers
        )

    def offers(self) -> list[str]:
        answer = self.desk.api.get(self.url, headers=self.headers).json()
        return [offer["id"] for offer in answer["offers"]]

    def accept(self, offer_id: str) -> Response:
        return self.desk.api.post(
            f"{self.url}/offers/{offer_id}/accept", headers=self.headers
        )


@pytest.fixture(autouse=True)
def empty_waitlist(db: Session) -> None:
    """Earlier tests commit, so their learners would still be in the queue."""
    db.execute(update(WaitlistEntry).values(closed_at=datetime.now(UTC)))
    db.execute(
        update(Reservation)
        .where(~Reservation.is_active)
        .values(
            start_at=Reservation.start_at - timedelta(days=60),
            end_at=Reservation.end_at - timedelta(days=60),
        )
    )
    db.commit()


def free_a_slot(desk: Desk) -> None:
    booked = desk.book(next_wednesday())
    assert booked.status_code == 201, booked.text
    assert desk.act(booked.json()["id"], "cancel", reason="Ill").status_code == 200


def run(api: TestClient) -> int:
    response = api.post(
        f"{API}/automation/jobs/waitlist-offers",
        headers={"X-Service-Key": settings.n8n_service_api_key},
    )
    assert response.status_code == 200
    return response.json()["queued"]


def expire_offers(db: Session) -> None:
    db.execute(update(WaitlistOffer).values(expires_at=datetime.now(UTC)))
    db.commit()


def test_the_longest_waiting_learner_is_asked_first_then_the_next(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    first, second = Waiting(desk), Waiting(desk)
    assert first.joined.status_code == 201
    assert first.join().status_code == 409
    free_a_slot(desk)

    assert run(desk.api) == 1
    assert run(desk.api) == 0
    (offer,) = first.offers()
    assert second.offers() == []
    message = db.scalars(
        select(Notification).where(Notification.learner_id == first.learner.id)
    ).one()
    assert message.idempotency_key == f"waitlist-offer:{offer}:email"

    expire_offers(db)
    assert first.offers() == []
    assert first.accept(offer).status_code == 410
    # A late message would only offer something that is gone.
    assert outbox.claim(db, message.outbox_event_id).send is False
    db.rollback()

    assert run(desk.api) == 1
    (offer,) = second.offers()
    assert first.accept(offer).status_code == 404
    accepted = second.accept(offer)
    assert accepted.status_code == 201
    assert datetime.fromisoformat(accepted.json()["start_at"]) == next_wednesday()
    assert second.accept(offer).status_code == 404
    expire_offers(db)
    assert run(desk.api) == 0


def test_an_offer_never_double_books(desk: Desk, db: Session) -> None:  # noqa: F811
    waiting = Waiting(desk)
    free_a_slot(desk)
    run(desk.api)
    (offer,) = waiting.offers()
    assert desk.book(next_wednesday()).status_code == 201

    assert waiting.accept(offer).status_code == 409

    # The learner keeps their place in the queue.
    db.expire_all()
    entry = db.get_one(WaitlistEntry, waiting.joined.json()["id"])
    assert entry.closed_at is None
    assert db.get_one(WaitlistOffer, offer).accepted_at is None


def test_a_slot_is_only_offered_to_someone_who_can_take_it(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    Waiting(desk, from_time="11:01", to_time="12:00")
    Waiting(desk, code="TWO_WHEELER")
    used_up, busy, left = Waiting(desk), Waiting(desk), Waiting(desk)
    # The instructor of the freed slot is a man.
    Waiting(desk).learner.wants_woman_instructor = True
    used_up.enrollment.lesson_quota = 1
    db.commit()
    day_before = next_wednesday() - timedelta(days=1)
    for waiting, start in ((used_up, day_before), (busy, next_wednesday())):
        other = Desk(desk.api, db, desk.headers)
        booked = other.book(
            start,
            learner=waiting.learner,
            enrollment_id=str(waiting.enrollment.id),
        )
        assert booked.status_code == 201, booked.text
    entry = left.joined.json()["id"]
    gone = desk.api.delete(f"{left.url}/{entry}", headers=left.headers)
    assert gone.status_code == 204
    free_a_slot(desk)

    assert run(desk.api) == 0


def test_two_runs_at_once_make_one_offer(desk: Desk, db: Session) -> None:  # noqa: F811
    Waiting(desk), Waiting(desk)
    free_a_slot(desk)

    def job(_: int) -> int:
        with SessionLocal() as session:
            queued = offer_freed_slots(session, datetime.now(UTC))
            session.commit()
            return queued

    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(job, range(2))) == [0, 1]


@pytest.mark.parametrize(
    "times",
    [
        {"from_time": "09:00", "to_time": "08:00"},
        {"from_time": "07:00+05:30", "to_time": "08:00+05:30"},
    ],
)
def test_impossible_waiting_times_are_refused(
    desk: Desk, times: dict[str, str]  # noqa: F811
) -> None:
    assert Waiting(desk, **times).joined.status_code == 422


@pytest.mark.skipif(not WORKFLOWS.exists(), reason="only the backend is mounted here")
def test_workflows_call_endpoints_that_exist_and_hold_no_credentials() -> None:
    api_paths = [path.split("/") for path in app.openapi()["paths"]]
    jobs = set()
    for file in WORKFLOWS.glob("*.json"):
        flow = json.loads(file.read_text(encoding="utf-8"))
        for node in flow["nodes"]:
            assert "credentials" not in node, file.name
            url = node["parameters"].get("url", "")
            if "backend:8000" not in url:
                continue
            parts = url.split("backend:8000")[1].split("/")
            assert any(
                len(path) == len(parts)
                and all(a == b or a.startswith("{") for a, b in zip(path, parts))
                for path in api_paths
            ), url
            assert node["parameters"]["authentication"] == "genericCredentialType"
            assert node["retryOnFail"] and node["maxTries"] == 3
            if "/jobs/" in url:
                jobs.add(parts[-1])
    assert jobs == {
        "enquiry-follow-ups",
        "lesson-reminders",
        "lesson-summaries",
        "licence-alerts",
        "vehicle-reminders",
        "waitlist-offers",
    }
