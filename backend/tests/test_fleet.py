"""Vehicle records, replacing a broken-down car, and in-app notifications."""

from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AuditEvent,
    BreakdownIncident,
    InternalNotification,
    Notification,
)
from app.models.identity import UserRole
from app.models.onboarding import VehicleType
from app.services.automation import run_vehicle_reminders
from tests.conftest import add_learner, add_user, auth
from tests.test_reservations import (
    API,
    Desk,
    add_instructor,
    add_vehicle,
    desk,  # noqa: F401
    enroll,
    next_wednesday,
)

FLEET = f"{API}/fleet/vehicles"


def test_vehicle_is_registered_changed_and_audited(
    api: TestClient, officer: dict[str, str]
) -> None:
    number = uuid4().hex[:12]
    body = {
        "name": f"F-{number}",
        "registration_number": f" mh 12 {number} ",
        "vehicle_type": "CAR",
        "model": "Swift",
        "puc_due_date": "2031-01-06",
    }
    created = api.post(FLEET, json=body, headers=officer)
    assert created.status_code == 201, created.text
    assert created.json()["registration_number"] == f"MH12{number.upper()}"
    assert api.post(FLEET, json=body, headers=officer).status_code == 409

    url = f"{FLEET}/{created.json()['id']}"
    dates = {"puc_due_date": "2032-01-06", "insurance_due_date": None}
    assert api.patch(url, json=dates, headers=officer).status_code == 200
    assert api.patch(url, json={"name": None}, headers=officer).status_code == 422
    history = api.get(f"{url}/history", headers=officer).json()
    assert history[0]["details"]["from"]["puc_due_date"] == "2031-01-06"


def test_odometer_fuel_and_service_only_go_forward(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    vehicle_id = str(add_vehicle(db).id)
    instructor = auth(add_user(db, UserRole.INSTRUCTOR))
    fuel = {
        "vehicle_id": vehicle_id,
        "filled_at": "2026-01-06T10:00:00+05:30",
        "litres": "20.5",
        "cost": "2100",
        "odometer_km": 500,
    }
    service = {
        "vehicle_id": vehicle_id,
        "service_date": "2026-01-07",
        "description": "Oil",
        "odometer_km": 520,
        "cost": "900",
    }
    records = f"{API}/fleet/fuel-records"
    assert api.post(records, json=fuel, headers=instructor).status_code == 201
    naive = fuel | {"filled_at": "2026-01-06T10:00:00"}
    assert api.post(records, json=naive, headers=instructor).status_code == 422
    maintenance = api.post(f"{API}/fleet/maintenance", json=service, headers=officer)
    assert maintenance.status_code == 201

    url = f"{FLEET}/{vehicle_id}/odometer"
    back = api.post(url, json={"odometer_km": 510}, headers=instructor)
    assert back.status_code == 422
    assert api.get(url, headers=instructor).json()["odometer_km"] == 520


@pytest.mark.parametrize("role", [UserRole.LEARNER, UserRole.PARENT])
def test_vehicle_papers_are_hidden_from_learners_and_parents(
    api: TestClient, db: Session, role: UserRole
) -> None:
    car, headers = add_vehicle(db), auth(add_user(db, role))

    listed = api.get(f"{API}/vehicles", headers=headers).json()

    assert set(listed[0]) == {"id", "name", "vehicle_type", "model"}
    slot = "start_at=2031-01-06T10:00:00Z&end_at=2031-01-06T11:00:00Z"
    for url in (
        FLEET,
        f"{FLEET}/availability?{slot}",
        f"{FLEET}/{car.id}",
        f"{FLEET}/{car.id}/availability?{slot}",
        f"{FLEET}/{car.id}/odometer",
        f"{FLEET}/{car.id}/history",
        f"{FLEET}/{car.id}/maintenance",
        f"{FLEET}/{car.id}/fuel-history",
        f"{API}/breakdowns",
    ):
        assert api.get(url, headers=headers).status_code == 403, url


def test_replacement_car_must_suit_and_be_free_with_its_buffer(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    lesson = desk.book(next_wednesday(10)).json()["id"]
    busy, spare = add_vehicle(db), add_vehicle(db)
    other = add_learner(db)
    # Starts right when the lesson ends, so only the travel buffer is in the way.
    booked = desk.book(
        next_wednesday(10, 45),
        learner=other,
        enrollment_id=str(enroll(db, other).id),
        vehicle_id=str(busy.id),
        instructor_id=str(add_instructor(db).id),
    )
    assert booked.status_code == 201, booked.text
    report = desk.api.post(
        f"{API}/breakdowns",
        json={"vehicle_id": str(desk.car.id), "description": "Flat battery"},
        headers=desk.headers,
    )
    url = f"{API}/breakdowns/{report.json()['id']}"

    def replace(vehicle_id) -> int:
        params = {"reservation_id": lesson, "replacement_vehicle_id": str(vehicle_id)}
        answer = desk.api.post(
            f"{url}/replace-vehicle", params=params, headers=desk.headers
        )
        return answer.status_code

    scooter = add_vehicle(db, VehicleType.SCOOTER)
    codes = [replace(x) for x in (uuid4(), desk.car.id, scooter.id, busy.id)]
    assert codes == [404, 409, 409, 409]
    incident = db.get_one(BreakdownIncident, report.json()["id"])
    db.refresh(incident)
    assert incident.replacement_vehicle_id is None

    assert replace(spare.id) == 200
    db.refresh(incident)
    assert incident.replacement_vehicle_id == spare.id
    assert desk.api.post(f"{url}/resolve", headers=desk.headers).status_code == 200
    assert desk.api.post(f"{url}/resolve", headers=desk.headers).status_code == 409
    actions = select(AuditEvent.action).where(AuditEvent.entity_id == incident.id)
    assert set(db.scalars(actions)) == {
        "breakdown.vehicle_replaced",
        "breakdown.resolved",
    }


def test_notifications_are_shown_only_to_their_audience(
    api: TestClient, db: Session
) -> None:
    user, stranger = add_user(db, UserRole.LEARNER), add_user(db, UserRole.LEARNER)
    item = InternalNotification(
        audience_user_id=user.id, category="TEST", title="Hello", body="Hello"
    )
    db.add(item)
    db.commit()
    url = f"{API}/notifications"

    assert api.get(url, headers=auth(stranger)).json() == []
    denied = api.post(f"{url}/{item.id}/read", headers=auth(stranger))
    assert denied.status_code == 404
    done = api.post(f"{url}/{item.id}/acknowledge", headers=auth(user)).json()
    assert done["read_at"] and done["acknowledged_at"]
    unread = api.get(url, params={"unread_only": True}, headers=auth(user))
    assert unread.json() == []


def test_a_fine_is_traced_to_whoever_had_the_vehicle(
    desk: Desk, db: Session  # noqa: F811
) -> None:
    at = datetime.now(UTC) - timedelta(days=1)
    lesson = desk.direct(at)
    url = f"{API}/fleet/fines"

    def fine(when: datetime, **body):
        body = {
            "vehicle_id": str(desk.car.id),
            "challan_number": uuid4().hex,
            "violation_at": when.isoformat(),
            "description": "Red light",
            "amount": "500.00",
        } | body
        return desk.api.post(url, json=body, headers=desk.headers)

    traced = fine(at + timedelta(minutes=10))
    assert traced.status_code == 201, traced.text
    row = traced.json()
    assert row["reservation_id"] == lesson
    assert row["instructor_id"] == str(desk.instructor.id)
    again = fine(at, challan_number=row["challan_number"])
    assert again.status_code == 409
    assert fine(datetime.now(UTC) + timedelta(days=1)).status_code == 422

    unknown = fine(at - timedelta(hours=5)).json()
    assert (unknown["reservation_id"], unknown["instructor_id"]) == (None, None)
    change = {"instructor_id": str(desk.instructor.id), "paid_at": at.isoformat()}
    edited = desk.api.patch(
        f"{url}/{unknown['id']}", json=change, headers=desk.headers
    ).json()
    assert edited["instructor_id"] == str(desk.instructor.id) and edited["paid_at"]
    unpaid = {"vehicle_id": str(desk.car.id), "unpaid_only": True}
    rows = desk.api.get(url, params=unpaid, headers=desk.headers).json()
    assert [r["id"] for r in rows] == [row["id"]]
    for role in (UserRole.INSTRUCTOR, UserRole.LEARNER):
        headers = auth(add_user(db, role))
        assert desk.api.get(url, headers=headers).status_code == 403


def test_the_office_is_reminded_once_per_stage_of_each_paper(db: Session) -> None:
    owner = add_user(db, UserRole.OWNER)
    car = add_vehicle(db)
    car.insurance_due_date = date(2031, 3, 31)
    car.puc_due_date = date(2032, 1, 1)
    db.commit()

    def reminded(day: date) -> int:
        noon = datetime(day.year, day.month, day.day, 6, 30, tzinfo=UTC)
        run_vehicle_reminders(db, noon)
        return len(
            db.scalars(
                select(Notification).where(
                    Notification.user_id == owner.id,
                    Notification.body.contains(car.name),
                )
            ).all()
        )

    counts = [
        reminded(date(2031, month, day))
        for month, day in ((2, 28), (3, 1), (3, 2), (3, 24), (3, 25), (3, 31), (4, 9))
    ]
    assert counts == [0, 1, 1, 2, 2, 3, 3]
