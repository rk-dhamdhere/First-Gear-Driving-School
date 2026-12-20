"""Who may see what in the dashboard, search and automation views."""

from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session
from starlette.websockets import WebSocketDisconnect

from app.models import InternalNotification, Package, User, Vehicle
from app.models.identity import UserRole
from app.services.automation import SCHOOL_TIMEZONE
from tests.conftest import add_learner, add_user, auth
from tests.test_reservations import API, Desk, desk, next_wednesday  # noqa: F401


def test_dashboard_shows_each_role_only_its_own_figures(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    def overview(user: User) -> dict:
        return desk.api.get(f"{API}/dashboard/overview", headers=auth(user)).json()

    today = datetime.now(SCHOOL_TIMEZONE).replace(hour=12, minute=0, second=0, microsecond=0)
    desk.direct(today)
    learner = overview(desk.user)
    assert learner["learner_overview"] == {"total_learners": 1, "active_learners": 1}
    assert learner["scheduling_overview"] == {"today_sessions": 1}
    assert learner.keys() == {"learner_overview", "scheduling_overview"}
    instructor = overview(db.get_one(User, desk.instructor.user_id))
    assert instructor["learner_overview"]["total_learners"] == 1
    assert instructor.keys() == learner.keys()
    other = overview(add_user(db, UserRole.INSTRUCTOR))
    assert other["scheduling_overview"] == {"today_sessions": 0}

    officer = overview(add_user(db, UserRole.OFFICER))
    assert "automation_overview" in officer and "financial_overview" not in officer
    assert "financial_overview" in overview(add_user(db, UserRole.OWNER))


def test_recommendations_are_for_your_own_learner_and_can_be_booked(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    def ask(learner, headers):
        day = next_wednesday().date().isoformat()
        return desk.api.post(
            f"{API}/scheduling/recommendations",
            json={"learner_id": str(learner.id), "start_date": day, "vehicle_type": "CAR"},
            headers=headers,
        )

    assert ask(add_learner(db), auth(desk.user)).status_code == 404
    slot = ask(desk.learner, auth(desk.user)).json()[0]
    start = datetime.fromisoformat(slot["proposed_start_time"])
    end = datetime.fromisoformat(slot["proposed_end_time"])
    assert (start.hour, start.utcoffset()) == (6, timedelta(hours=5, minutes=30))
    assert end - start == timedelta(minutes=desk.enrollment.lesson_duration_min)
    booked = desk.book(
        start,
        vehicle_id=slot["suggested_vehicle"],
        instructor_id=slot["suggested_instructor"],
    )
    assert booked.status_code == 201


def test_risk_list_hides_other_instructors_learners(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    booked = desk.book(next_wednesday()).json()
    assert desk.act(booked["id"], "cancel", reason="Rain").status_code == 200

    def flagged(user: User) -> list[str]:
        rows = desk.api.get(
            f"{API}/learner-risk", params={"limit": 200}, headers=auth(user)
        ).json()
        return [row["learner_id"] for row in rows]

    assert str(desk.learner.id) in flagged(add_user(db, UserRole.OWNER))
    assert flagged(add_user(db, UserRole.INSTRUCTOR)) == []


def test_staff_can_read_automation_status_without_the_service_key(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    for path in ("workflows", "executions", "health"):
        url = f"{API}/automation/{path}"
        assert api.get(url, headers=officer).status_code == 200
        learner = auth(add_user(db, UserRole.LEARNER))
        assert api.get(url, headers=learner).status_code == 403
    # A login still does not open the n8n endpoints.
    assert api.post(f"{API}/automation/outbox/dispatch", headers=officer).status_code == 401


def test_notifications_filter_by_severity(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    db.add(
        InternalNotification(
            audience_role="OFFICER", category="T", severity="CRITICAL", title="T", body="T"
        )
    )
    db.commit()
    url = f"{API}/notifications"
    found = api.get(url, params={"severity": "CRITICAL"}, headers=officer).json()
    assert [row["severity"] for row in found] == ["CRITICAL"]
    assert api.get(url, params={"severity": "X"}, headers=officer).status_code == 422


def test_notification_socket_takes_the_token_as_its_first_message(
    api: TestClient, officer: dict[str, str]
) -> None:
    token = officer["Authorization"].removeprefix("Bearer ")
    with api.websocket_connect("/ws/notifications") as socket:
        socket.send_json({"token": token})
        assert socket.receive_json() == {"type": "connected", "role": "OFFICER"}
    for hello in ({"token": "bad"}, {}, []):
        with api.websocket_connect("/ws/notifications") as socket:
            socket.send_json(hello)
            with pytest.raises(WebSocketDisconnect) as error:
                socket.receive_json()
        assert error.value.code == 1008


def test_breakdown_sos_rings_the_bell_of_open_office_apps(
    desk: Desk, db: Session, monkeypatch: pytest.MonkeyPatch  # noqa: F811
) -> None:
    monkeypatch.setattr("app.main.PUSH_SECONDS", 0.05)
    with desk.api.websocket_connect("/ws/notifications") as socket:
        socket.send_json({"token": desk.headers["Authorization"].removeprefix("Bearer ")})
        assert socket.receive_json()["type"] == "connected"
        reported = desk.api.post(
            f"{API}/breakdowns",
            json={"vehicle_id": str(db.scalar(select(Vehicle.id).limit(1))), "description": "Flat tyre"},
            headers=desk.headers,
        )
        assert reported.status_code == 201
        assert socket.receive_json() == {"type": "notifications"}
    newest = desk.api.get(f"{API}/notifications", headers=desk.headers).json()[0]
    assert (newest["severity"], newest["entity_id"]) == ("CRITICAL", reported.json()["id"])


def test_courses_on_sale_are_public_and_retired_ones_are_not(
    api: TestClient, db: Session
) -> None:
    url = f"{API}/packages/public"
    codes = {row["code"] for row in api.get(url).json()}
    assert codes == {"TWO_WHEELER", "CAR_LEARNER", "CAR_LICENCE", "REFRESHER"}
    try:
        db.execute(update(Package).where(Package.code == "REFRESHER").values(is_active=False))
        db.commit()
        assert "REFRESHER" not in {row["code"] for row in api.get(url).json()}
    finally:
        db.execute(update(Package).where(Package.code == "REFRESHER").values(is_active=True))
        db.commit()
