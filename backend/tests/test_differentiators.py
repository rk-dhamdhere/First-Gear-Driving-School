"""Phase 4 differentiators, against a real PostgreSQL."""

import base64
import hashlib
import hmac
import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any, NamedTuple
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.websockets import WebSocketDisconnect

from app.core.config import settings
from app.core.exceptions import AppException
from app.db.seed import seed_sample_fleet
from app.models import (
    AuditEvent,
    Enrollment,
    FuelLog,
    Instructor,
    Learner,
    Lesson,
    LessonProof,
    LessonScorecard,
    MockTestAttempt,
    Notification,
    ParentLearnerLink,
    Payment,
    ReadinessScore,
    Reservation,
    RtoCase,
    Simulator,
    SimulatorSession,
    TelemetryPing,
    User,
    Vehicle,
)
from app.models.identity import UserRole
from app.models.training import LessonType, ProofPhase, RtoStatus, SessionStatus
from app.services import lesson_proofs, readiness, telemetry
from app.services.fleet_health import fleet_health
from tests.test_automation import add_user, client, db, token  # noqa: F401  (fixtures)
from tests.test_schema import enroll, reserve

API = "/api/v1"
NOW = datetime.now(UTC)
START, END = ProofPhase.START, ProofPhase.END


class Course(NamedTuple):
    enrollment: Enrollment
    learner: User
    instructor: User
    instructor_id: UUID
    vehicle: Vehicle


@pytest.fixture
def course(db: Session) -> Course:
    seed_sample_fleet(db)
    enrollment = enroll(db, "Asha")
    learner = add_user(db, UserRole.LEARNER, "+919800000301")
    db.get_one(Learner, enrollment.learner_id).user_id = learner.id
    instructor = db.scalars(select(Instructor).limit(1)).one()
    # A vehicle of its own, so other data cannot change its figures.
    vehicle = Vehicle(
        name="Test car",
        registration_number="TEST-1",
        vehicle_type="CAR",
        model="Test",
        is_dual_control=True,
    )
    db.add(vehicle)
    db.flush()
    user = db.get_one(User, instructor.user_id)
    return Course(enrollment, learner, user, instructor.id, vehicle)


@pytest.fixture
def owner(db: Session) -> User:
    return add_user(db, UserRole.OWNER, "+919800000302")


def add_lesson(
    db: Session,
    course: Course,
    start: datetime = NOW - timedelta(minutes=5),
    status: SessionStatus = SessionStatus.BOOKED,
) -> Lesson:
    reservation = reserve(
        db,
        "LESSON",
        start,
        vehicle_id=course.vehicle.id,
        instructor_id=course.instructor_id,
    )
    lesson = Lesson(
        reservation_id=reservation.id,
        learner_id=course.enrollment.learner_id,
        enrollment_id=course.enrollment.id,
        lesson_type=LessonType.COURSE,
        status=status,
    )
    db.add(lesson)
    db.flush()
    return lesson


def audits(db: Session, entity_id: UUID) -> list[AuditEvent]:
    return list(db.scalars(select(AuditEvent).where(AuditEvent.entity_id == entity_id)))


# --- Proof of lesson ---


def test_codes_start_and_end_a_lesson_once(
    client: TestClient, db: Session, course: Course
) -> None:
    lesson = add_lesson(db, course)
    learner, instructor = token(course.learner.id), token(course.instructor.id)

    def send(phase: str, code: str, odometer_km: int) -> Any:
        body = {"code": code, "odometer_km": odometer_km}
        url = f"{API}/lessons/{lesson.id}/proofs/{phase}/verify"
        return client.post(url, headers=instructor, json=body)

    def code(phase: str) -> str:
        url = f"{API}/lessons/{lesson.id}/proofs/{phase}/code"
        body = client.post(url, headers=learner).json()
        assert body["qr_payload"].endswith(body["code"])
        return body["code"]

    start = code("START")
    assert send("START", start, 100).json()["lesson_status"] == "IN_PROGRESS"
    assert send("START", start, 100).status_code == 409

    end = code("END")
    assert send("END", end, 99).status_code == 422
    assert send("END", end, 112).json()["lesson_status"] == "COMPLETED"
    assert send("END", end, 112).status_code == 409
    assert [a.action for a in audits(db, lesson.id)] == ["lesson.proof_verified"] * 2


def test_expired_code_is_rejected_and_a_new_one_works(
    db: Session, course: Course
) -> None:
    lesson = add_lesson(db, course)
    code, expires_at = lesson_proofs.issue_code(db, course.learner, lesson.id, START)

    with pytest.raises(AppException) as error:
        lesson_proofs.verify_code(
            db, course.instructor, lesson.id, START, code, now=expires_at
        )
    assert error.value.status_code == 410
    assert lesson.status == SessionStatus.BOOKED

    code, _ = lesson_proofs.issue_code(db, course.learner, lesson.id, START)
    lesson_proofs.verify_code(db, course.instructor, lesson.id, START, code)
    assert lesson.status == SessionStatus.IN_PROGRESS


def test_guessing_a_code_is_cut_off(
    client: TestClient, db: Session, course: Course
) -> None:
    lesson = add_lesson(db, course)
    code, _ = lesson_proofs.issue_code(db, course.learner, lesson.id, START)
    wrong = f"{(int(code) + 1) % 10_000:04}"

    def verify(value: str) -> int:
        url = f"{API}/lessons/{lesson.id}/proofs/START/verify"
        headers = token(course.instructor.id)
        return client.post(url, headers=headers, json={"code": value}).status_code

    assert [verify(wrong) for _ in range(5)] == [400] * 5
    assert verify(code) == 429
    stored = db.scalars(select(LessonProof)).one()
    assert code not in stored.code_hash


def test_only_the_people_on_the_lesson_can_use_codes(
    client: TestClient, db: Session, course: Course
) -> None:
    lesson = add_lesson(db, course)
    url = f"{API}/lessons/{lesson.id}/proofs/START"
    stranger = add_user(db, UserRole.LEARNER, "+919800000303")
    other = db.scalars(
        select(User).where(
            User.role == UserRole.INSTRUCTOR, User.id != course.instructor.id
        )
    ).first()

    assert client.post(f"{url}/code", headers=token(stranger.id)).status_code == 404
    # An instructor must not be able to confirm a lesson alone.
    headers = token(course.instructor.id)
    assert client.post(f"{url}/code", headers=headers).status_code == 403
    body = {"code": "0000"}
    assert (
        client.post(f"{url}/verify", headers=token(other.id), json=body).status_code
        == 404
    )


def test_office_exception_needs_a_reason_and_is_audited(
    client: TestClient, db: Session, course: Course, owner: User
) -> None:
    lesson = add_lesson(db, course)
    url = f"{API}/lessons/{lesson.id}/proofs/START/exception"
    reason = {"reason": "Phone battery was flat"}

    assert client.post(url, headers=token(owner.id), json={"reason": " "}).status_code == 422
    assert client.post(url, headers=token(course.instructor.id), json=reason).status_code == 403
    assert client.post(url, headers=token(owner.id), json=reason).status_code == 200

    audit = audits(db, lesson.id)[0]
    assert (audit.action, audit.actor_user_id) == ("lesson.proof_exception", owner.id)
    assert audit.details["reason"] == reason["reason"]


def test_lesson_cannot_start_early_or_after_cancellation(
    db: Session, course: Course
) -> None:
    lesson = add_lesson(db, course, NOW + timedelta(hours=1))
    with pytest.raises(AppException, match="too early"):
        lesson_proofs.issue_code(db, course.learner, lesson.id, START)
    db.get_one(Reservation, lesson.reservation_id).is_active = False
    db.flush()
    with pytest.raises(AppException, match="Cannot record"):
        lesson_proofs.issue_code(
            db, course.learner, lesson.id, START, NOW + timedelta(hours=1)
        )


# --- Test readiness ---


def add_inputs(db: Session, course: Course, rating: int = 4) -> None:
    """Mock 80%, simulator 2 of 4 = 50%, attendance 3 of 4 = 75%, skills rating/5."""
    learner_id = course.enrollment.learner_id
    db.add(
        MockTestAttempt(
            learner_id=learner_id, correct_answers=8, total_questions=10, passed=True
        )
    )
    simulator_id = db.scalars(select(Simulator.id).limit(1)).one()
    for day in (1, 2):
        slot = reserve(
            db, "SIMULATOR", NOW - timedelta(days=day), simulator_id=simulator_id
        )
        db.add(
            SimulatorSession(
                reservation_id=slot.id,
                enrollment_id=course.enrollment.id,
                status=SessionStatus.COMPLETED,
            )
        )
    for day in (3, 4, 5):
        lesson = add_lesson(
            db, course, NOW - timedelta(days=day), SessionStatus.COMPLETED
        )
        db.add(
            LessonScorecard(
                lesson_id=lesson.id,
                skill_ratings={"clutch": rating, "parking": rating, "note": "ok"},
            )
        )
    add_lesson(db, course, NOW - timedelta(days=6), SessionStatus.NO_SHOW)
    db.flush()


def book_test(db: Session, course: Course, start: datetime) -> None:
    duty = reserve(
        db,
        "RTO_DUTY",
        start,
        vehicle_id=course.vehicle.id,
        instructor_id=course.instructor_id,
    )
    today = NOW.date()
    db.add(
        RtoCase(
            enrollment_id=course.enrollment.id,
            status=RtoStatus.TEST_BOOKED,
            ll_issue_date=today - timedelta(days=40),
            ll_eligibility_date=today - timedelta(days=10),
            ll_expiry_date=today + timedelta(days=140),
            rto_duty_reservation_id=duty.id,
            assigned_practice_vehicle_id=course.vehicle.id,
        )
    )
    db.flush()


def test_score_is_weighted_and_flags_a_test_within_10_days(
    client: TestClient, db: Session, course: Course, owner: User
) -> None:
    add_inputs(db, course)
    book_test(db, course, NOW + timedelta(days=9))
    url = f"{API}/enrollments/{course.enrollment.id}/readiness"

    body = client.post(url, headers=token(owner.id)).json()

    # 0.35*80 + 0.15*50 + 0.20*75 + 0.30*80
    assert Decimal(body["score"]) == Decimal("74.5")
    assert body["flag"] == "BELOW_THRESHOLD"
    assert body["is_advisory"] is True
    assert (body["weights_version"], body["score_version"]) == (1, 1)
    assert body["inputs"]["simulator"]["count"] == 2
    assert all("as_of" in value for value in body["inputs"].values())
    at_risk = client.get(f"{API}/readiness/at-risk", headers=token(owner.id)).json()
    assert str(course.enrollment.learner_id) in [row["learner_id"] for row in at_risk]
    assert client.post(url, headers=token(course.learner.id)).status_code == 403


def test_missing_inputs_are_listed_and_give_no_score(
    db: Session, course: Course
) -> None:
    book_test(db, course, NOW + timedelta(days=3))
    add_lesson(db, course, NOW - timedelta(days=1), SessionStatus.COMPLETED)

    score = readiness.save_score(db, course.enrollment.id)

    assert score.score is None
    assert score.missing_inputs == ["mock_tests", "simulator", "skills"]
    assert list(score.inputs) == ["attendance"]
    assert score.flag == "MISSING_INPUTS"


def test_package_without_simulator_is_scored_on_the_rest(
    db: Session, course: Course
) -> None:
    add_inputs(db, course)
    course.enrollment.simulator_quota = 0
    db.flush()

    score = readiness.calculate(db, course.enrollment)

    # (35*80 + 20*75 + 30*80) / 85
    assert score.score == Decimal("78.8")
    assert score.missing_inputs == []


@pytest.mark.parametrize(
    ("score", "days", "flag"),
    [
        ("74.9", 10, "BELOW_THRESHOLD"),
        ("75.0", 10, None),
        ("74.9", 10.01, None),
        ("74.9", -0.01, None),
        (None, 10, "MISSING_INPUTS"),
    ],
)
def test_flag_boundaries(score: str | None, days: float, flag: str | None) -> None:
    value = Decimal(score) if score else None
    assert readiness.flag_for(value, NOW + timedelta(days=days), NOW) == flag


def test_owner_changes_weights_as_a_new_version(
    client: TestClient, db: Session, course: Course, owner: User
) -> None:
    add_inputs(db, course)
    old = readiness.save_score(db, course.enrollment.id)
    url = f"{API}/readiness/weights"
    weights = {"mock_tests": 100, "simulator": 0, "attendance": 0, "skills": 0}
    officer = add_user(db, UserRole.OFFICER, "+919800000304")

    assert client.put(url, headers=token(officer.id), json=weights).status_code == 403
    uneven = {**weights, "skills": 1}
    assert client.put(url, headers=token(owner.id), json=uneven).status_code == 422
    assert client.put(url, headers=token(owner.id), json=weights).status_code == 200

    new = readiness.save_score(db, course.enrollment.id)
    assert new.score == 80
    assert new.weights_version > old.weights_version
    saved = db.get_one(ReadinessScore, old.id, populate_existing=True)
    assert saved.score == Decimal("74.5")


# --- Driving passport ---


def share(client: TestClient, course: Course, **body: Any) -> Any:
    return client.post(
        f"{API}/enrollments/{course.enrollment.id}/passports",
        headers=token(course.learner.id),
        json=body,
    )


def sign_off(client: TestClient, course: Course) -> int:
    return client.post(
        f"{API}/enrollments/{course.enrollment.id}/sign-off",
        headers=token(course.instructor.id),
        json={"public_note": "Confident driver"},
    ).status_code


def test_passport_needs_consent_and_sign_off_and_can_be_revoked(
    client: TestClient, db: Session, course: Course
) -> None:
    assert sign_off(client, course) == 404
    add_inputs(db, course)
    assert share(client, course, consent=True).status_code == 409
    assert sign_off(client, course) == 201
    assert sign_off(client, course) == 409
    assert share(client, course).status_code == 422
    assert share(client, course, consent=False).status_code == 422
    created = share(client, course, consent=True).json()
    link = f"{API}/passports/{created['token']}"

    shown = client.get(link)

    assert shown.headers["cache-control"] == "no-store"
    body = shown.json()
    assert (body["hours_driven"], body["simulator_hours"]) == (2.2, 1.5)
    # No odometer readings, so no distance is claimed.
    assert body["km_logged"] is None
    assert body["mock_tests"][0]["correct_answers"] == 8
    assert body["sign_off"]["public_note"] == "Confident driver"
    assert "+91" not in shown.text

    revoke = f"{API}/passports/{created['id']}/revoke"
    stranger = add_user(db, UserRole.LEARNER, "+919800000305")
    links = f"{API}/enrollments/{course.enrollment.id}/passports"
    mine = client.get(links, headers=token(course.learner.id))
    assert [row["id"] for row in mine.json()] == [created["id"]]
    assert created["token"] not in mine.text
    assert client.get(links, headers=token(stranger.id)).json() == []
    assert client.post(revoke, headers=token(stranger.id)).status_code == 404
    assert client.get(link).status_code == 200
    assert client.post(revoke, headers=token(course.learner.id)).status_code == 204
    assert client.get(link).status_code == 404
    assert client.get(links, headers=token(course.learner.id)).json() == []


def test_passport_expires(client: TestClient, db: Session, course: Course) -> None:
    from app.services.passports import view_passport

    add_inputs(db, course)
    sign_off(client, course)
    created = share(client, course, consent=True, expires_in_days=1).json()

    view_passport(db, created["token"], NOW + timedelta(hours=23))
    with pytest.raises(AppException) as error:
        view_passport(db, created["token"], NOW + timedelta(hours=25))
    assert error.value.status_code == 404


def test_passport_counts_km_from_odometer_readings(
    client: TestClient, db: Session, course: Course
) -> None:
    lesson = add_lesson(db, course)
    for phase, km in ((START, 100), (END, 112)):
        lesson_proofs.make_exception(
            db, course.instructor, lesson.id, phase, "test", km
        )
    sign_off(client, course)
    created = share(client, course, consent=True).json()

    assert client.get(f"{API}/passports/{created['token']}").json()["km_logged"] == 12


# --- Simulated GPS and impact alerts ---


def test_pings_are_labelled_simulated_and_only_sent_on_duty(
    db: Session, course: Course
) -> None:
    lesson = add_lesson(db, course)

    def mine(now: datetime) -> list[dict[str, Any]]:
        positions = telemetry.live_positions(db, now)
        assert positions["is_simulated"] is True
        return [
            v for v in positions["vehicles"] if v["vehicle_id"] == str(course.vehicle.id)
        ]

    for seconds in (0, 12):
        pings = telemetry.simulate_pings(db, NOW + timedelta(seconds=seconds))
        assert pings and all(ping.is_simulated for ping in pings)
    # The latest ping only.
    assert [v["is_simulated"] for v in mine(NOW + timedelta(seconds=13))] == [True]

    after = NOW + timedelta(hours=1)
    assert mine(after) == []
    assert course.vehicle.id not in [
        p.vehicle_id for p in telemetry.simulate_pings(db, after)
    ]
    lesson.status = SessionStatus.COMPLETED
    db.flush()
    assert mine(NOW + timedelta(seconds=13)) == []


def test_database_refuses_an_unlabelled_ping(db: Session, course: Course) -> None:
    lesson = add_lesson(db, course)
    db.add(
        TelemetryPing(
            vehicle_id=course.vehicle.id,
            reservation_id=lesson.reservation_id,
            recorded_at=NOW,
            latitude=18.5,
            longitude=73.8,
            speed_kmh=10,
            is_simulated=False,
        )
    )
    with pytest.raises(IntegrityError, match="simulated_only"):
        db.flush()


def test_live_map_is_for_the_owner_only(
    client: TestClient, db: Session, course: Course, owner: User
) -> None:
    add_lesson(db, course)
    telemetry.simulate_pings(db)
    officer = add_user(db, UserRole.OFFICER, "+919800000306")
    bearer = token(owner.id)["Authorization"].removeprefix("Bearer ")

    with client.websocket_connect(f"{API}/telemetry/live") as socket:
        socket.send_json({"token": bearer})
        message = socket.receive_json()
    assert message["is_simulated"] is True
    assert all(v["is_simulated"] is True for v in message["vehicles"])
    assert str(course.vehicle.id) in [v["vehicle_id"] for v in message["vehicles"]]

    officer_token = token(officer.id)["Authorization"].removeprefix("Bearer ")
    for hello in ({"token": officer_token}, {"token": "bad"}, {}, []):
        with client.websocket_connect(f"{API}/telemetry/live") as socket:
            socket.send_json(hello)
            with pytest.raises(WebSocketDisconnect) as error:
                socket.receive_json()
        assert error.value.code == 1008


def add_parent(
    db: Session, course: Course, phone: str, consent: bool, revoked: bool = False
) -> User:
    parent = add_user(db, UserRole.PARENT, phone)
    db.add(
        ParentLearnerLink(
            parent_user_id=parent.id,
            learner_id=course.enrollment.learner_id,
            consent_granted_by_learner=consent,
            consent_timestamp=NOW if consent else None,
            revoked_at=NOW if revoked else None,
        )
    )
    db.flush()
    return parent


def inbox(db: Session, user: User) -> list[str]:
    return list(
        db.scalars(select(Notification.body).where(Notification.user_id == user.id))
    )


def test_family_hears_of_an_impact_only_after_the_instructor_confirms(
    client: TestClient, db: Session, course: Course, owner: User
) -> None:
    parent = add_parent(db, course, "+919800000307", consent=True)
    silent = [
        add_parent(db, course, "+919800000308", consent=False),
        add_parent(db, course, "+919800000309", consent=True, revoked=True),
    ]
    body = {"vehicle_id": str(course.vehicle.id), "g_force": 3.5}
    url = f"{API}/impact-alerts"
    assert client.post(f"{url}/simulate", headers=token(owner.id), json=body).status_code == 409

    add_lesson(db, course)
    alert = client.post(f"{url}/simulate", headers=token(owner.id), json=body).json()
    assert alert["is_simulated"] is True
    assert len(inbox(db, owner)) == 1 and "SIMULATED" in inbox(db, owner)[0]
    assert inbox(db, parent) == []

    review = f"{url}/{alert['id']}/review"
    confirmed = {"outcome": "CONFIRMED"}
    assert client.post(review, headers=token(owner.id), json=confirmed).status_code == 403
    mine = token(course.instructor.id)
    assert [a["id"] for a in client.get(url, headers=mine).json()] == [alert["id"]]
    assert client.post(review, headers=mine, json=confirmed).json() == {
        "family_messages_queued": 1
    }
    assert client.post(review, headers=mine, json=confirmed).status_code == 409
    assert len(inbox(db, parent)) == 1 and "SIMULATED" in inbox(db, parent)[0]
    assert [inbox(db, user) for user in silent] == [[], []]


def test_false_alarm_never_reaches_the_family(
    client: TestClient, db: Session, course: Course, owner: User
) -> None:
    parent = add_parent(db, course, "+919800000310", consent=True)
    add_lesson(db, course)
    body = {"vehicle_id": str(course.vehicle.id), "g_force": 3.5}
    url = f"{API}/impact-alerts"
    alert = client.post(f"{url}/simulate", headers=token(owner.id), json=body).json()

    response = client.post(
        f"{url}/{alert['id']}/review",
        headers=token(course.instructor.id),
        json={"outcome": "FALSE_ALARM"},
    )

    assert response.json() == {"family_messages_queued": 0}
    assert inbox(db, parent) == []


# --- Fleet health ---


def add_fuel(db: Session, vehicle: Vehicle, odometer_km: int, cost: int) -> None:
    db.add(
        FuelLog(
            vehicle_id=vehicle.id,
            filled_at=NOW - timedelta(days=1),
            litres=10,
            cost=cost,
            odometer_km=odometer_km,
        )
    )
    db.flush()


def test_cost_per_km_is_not_available_without_distance(
    client: TestClient, db: Session, course: Course, owner: User
) -> None:
    def health() -> dict[str, Any]:
        rows = client.get(f"{API}/fleet/health", headers=token(owner.id)).json()
        return next(r for r in rows if r["vehicle_id"] == str(course.vehicle.id))

    missing = health()
    assert (missing["distance_km"], missing["cost_per_km"]) == (None, None)

    add_fuel(db, course.vehicle, 5000, 1000)
    add_fuel(db, course.vehicle, 5000, 500)
    zero = health()
    assert (zero["distance_km"], zero["cost_per_km"]) == (0, None)

    add_fuel(db, course.vehicle, 5400, 300)
    assert Decimal(health()["cost_per_km"]) == Decimal("4.50")


def test_health_score_lists_its_deductions_and_missing_dates(
    db: Session, course: Course
) -> None:
    def health() -> Any:
        return next(
            row for row in fleet_health(db, 90) if row.vehicle_id == course.vehicle.id
        )

    assert health().health_score is None
    assert "insurance_due_date" in health().missing_inputs

    later = NOW.date() + timedelta(days=30)
    course.vehicle.insurance_due_date = course.vehicle.puc_due_date = later
    course.vehicle.service_due_date = NOW.date() - timedelta(days=2)
    db.flush()
    assert health().health_score == 75
    assert [d.points for d in health().deductions] == [25]


# --- Payment webhooks ---


@pytest.fixture
def gateway(monkeypatch: pytest.MonkeyPatch) -> str:
    secret = "sandbox-secret"
    monkeypatch.setattr(settings, "razorpay_test_webhook_secret", secret)
    monkeypatch.setattr(settings, "cashfree_test_client_secret", secret)
    return secret


def new_link(client: TestClient, course: Course, owner: User, provider: str) -> str:
    return client.post(
        f"{API}/enrollments/{course.enrollment.id}/payment-links",
        headers=token(owner.id),
        json={"provider": provider, "amount": "500.50"},
    ).json()["id"]


def razorpay(link_id: str, txn_id: str, **payment: Any) -> bytes:
    entity = {"id": txn_id, "amount": 50050, "currency": "INR", **payment}
    payload = {
        "payment_link": {"entity": {"reference_id": link_id}},
        "payment": {"entity": entity},
    }
    return json.dumps({"event": "payment_link.paid", "payload": payload}).encode()


def deliver_razorpay(client: TestClient, secret: str, body: bytes) -> Any:
    signature = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return client.post(
        f"{API}/webhooks/payments/RAZORPAY",
        content=body,
        headers={"X-Razorpay-Signature": signature},
    )


def payments(db: Session, course: Course) -> list[Payment]:
    return list(
        db.scalars(
            select(Payment).where(Payment.enrollment_id == course.enrollment.id)
        )
    )


def test_replayed_razorpay_webhook_records_one_payment(
    client: TestClient, db: Session, course: Course, owner: User, gateway: str
) -> None:
    body = razorpay(new_link(client, course, owner, "RAZORPAY"), "pay_test1")

    results = [deliver_razorpay(client, gateway, body).json()["status"] for _ in range(3)]

    assert results == ["recorded", "duplicate", "duplicate"]
    payment = payments(db, course)[0]
    assert len(payments(db, course)) == 1
    assert (payment.amount, payment.provider_txn_id) == (Decimal("500.50"), "pay_test1")
    assert len(audits(db, payment.id)) == 1


def test_webhook_losing_a_race_on_the_other_unique_key_is_a_duplicate(
    client: TestClient, db: Session, course: Course, owner: User, gateway: str
) -> None:
    body = razorpay(new_link(client, course, owner, "RAZORPAY"), "pay_race")
    db.add(
        Payment(
            enrollment_id=course.enrollment.id,
            amount=1,
            method="UPI",
            idempotency_key="razorpay:pay_race",
        )
    )
    db.flush()

    assert deliver_razorpay(client, gateway, body).json()["status"] == "duplicate"


def test_replayed_cashfree_webhook_records_one_payment(
    client: TestClient, db: Session, course: Course, owner: User, gateway: str
) -> None:
    order = {
        "order_amount": "500.50",
        "transaction_id": 1021206,
        "transaction_status": "SUCCESS",
    }
    link_id = new_link(client, course, owner, "CASHFREE")

    def deliver(order: dict[str, Any] | None) -> str:
        data = {"link_id": link_id, "link_currency": "INR", "order": order}
        body = json.dumps({"type": "PAYMENT_LINK_EVENT", "data": data}).encode()
        stamp = "1746427759733"
        digest = hmac.new(gateway.encode(), stamp.encode() + body, hashlib.sha256)
        headers = {
            "x-webhook-timestamp": stamp,
            "x-webhook-signature": base64.b64encode(digest.digest()).decode(),
        }
        url = f"{API}/webhooks/payments/CASHFREE"
        return client.post(url, content=body, headers=headers).json()["status"]

    assert deliver(None) == "ignored"
    assert deliver({**order, "transaction_status": "FAILED"}) == "ignored"
    assert [deliver(order), deliver(order)] == ["recorded", "duplicate"]
    assert [p.amount for p in payments(db, course)] == [Decimal("500.50")]


def test_bad_webhooks_record_nothing(
    client: TestClient,
    db: Session,
    course: Course,
    owner: User,
    gateway: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    link_id = new_link(client, course, owner, "RAZORPAY")
    good = razorpay(link_id, "pay_test2")

    assert deliver_razorpay(client, "wrong-secret", good).status_code == 401
    assert client.post(f"{API}/webhooks/payments/RAZORPAY", content=good).status_code == 401
    for body in (b"{}", b"[]", b"not json", razorpay(link_id, "pay_test3", amount=0)):
        assert deliver_razorpay(client, gateway, body).status_code == 400
    for body in (
        razorpay(str(uuid4()), "pay_test4"),
        razorpay("not-ours", "pay_test5"),
        razorpay(new_link(client, course, owner, "CASHFREE"), "pay_test6"),
        razorpay(link_id, "pay_test7", currency="USD"),
    ):
        assert deliver_razorpay(client, gateway, body).json()["status"] == "ignored"
    # Sandbox money must never enter a live ledger.
    monkeypatch.setattr(settings, "environment", "production")
    assert deliver_razorpay(client, gateway, good).status_code == 503
    assert payments(db, course) == []
    assert db.scalar(select(func.count()).select_from(Payment)) == 0
