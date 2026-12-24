"""Follow-ups, alerts and message delivery, against a real PostgreSQL."""

import json
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from functools import partial
from typing import Any
from uuid import UUID, uuid4

import httpx
import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.seed import seed_packages, seed_sample_fleet
from app.db.session import engine, get_db
from app.main import app
from app.models import (
    AuditEvent,
    FollowUpLog,
    Instructor,
    Learner,
    Lesson,
    LessonScorecard,
    Notification,
    OutboxEvent,
    Package,
    Reservation,
    RtoCase,
    User,
    Vehicle,
)
from app.models.identity import UserRole
from app.models.onboarding import LearnerStatus
from app.models.reliability import (
    FollowUpStep,
    FollowUpStopReason,
    NotificationChannel,
    NotificationStatus,
    OutboxStatus,
)
from app.models.scheduling import ReservationType
from app.models.training import LessonType, RtoStatus, SessionStatus
from app.schemas.automation import DeliveryOutcome
from app.services import automation, outbox
from app.services.learners import new_enrollment
from tests.conftest import new_phone

SERVICE = {"X-Service-Key": settings.n8n_service_api_key}
PHONE = "+919800000123"
EMAIL = "asha@example.com"
NOW = datetime.now(UTC)


@pytest.fixture
def db(database: None) -> Iterator[Session]:
    """Undoes everything at the end, even what the code under test commits."""
    with engine.connect() as connection:
        transaction = connection.begin()
        with Session(
            connection,
            join_transaction_mode="create_savepoint",
            autoflush=False,
            expire_on_commit=False,
        ) as session:
            yield session
        transaction.rollback()


@pytest.fixture
def client(db: Session) -> Iterator[TestClient]:
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def webhooks(monkeypatch: pytest.MonkeyPatch) -> list[httpx.Request]:
    """Records what FastAPI posts to n8n."""
    requests: list[httpx.Request] = []

    def accept(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200)

    use_transport(monkeypatch, accept)
    return requests


def use_transport(monkeypatch: pytest.MonkeyPatch, handler: Any) -> None:
    monkeypatch.setattr(
        outbox.httpx,
        "Client",
        partial(httpx.Client, transport=httpx.MockTransport(handler)),
    )


def add_user(db: Session, role: UserRole, phone: str) -> User:
    user = User(
        full_name=f"Test {role}", phone=phone, email=EMAIL, role=role
    )
    db.add(user)
    db.flush()
    return user


def token(user_id: UUID, **claims: Any) -> dict[str, str]:
    body = {"sub": str(user_id), "exp": NOW + timedelta(hours=1), **claims}
    encoded = jwt.encode(body, settings.jwt_secret, algorithm="HS256")
    return {"Authorization": f"Bearer {encoded}"}


@pytest.fixture
def officer(db: Session) -> User:
    return add_user(db, UserRole.OFFICER, "+919800000201")


def add_enquiry(db: Session, phone: str = PHONE) -> Learner:
    return automation.create_enquiry(
        db, NOW, full_name="Asha", phone=phone, email=EMAIL
    )


def messages(db: Session, learner: Learner) -> list[Notification]:
    return list(
        db.scalars(
            select(Notification)
            .where(Notification.learner_id == learner.id)
            .order_by(Notification.idempotency_key)
        )
    )


def logs(db: Session, learner: Learner) -> dict[FollowUpStep, FollowUpLog]:
    rows = db.scalars(select(FollowUpLog).where(FollowUpLog.learner_id == learner.id))
    return {log.step: log for log in rows}


def event_of(db: Session, notification: Notification) -> OutboxEvent:
    return db.get_one(OutboxEvent, notification.outbox_event_id)


def queue_day_1(db: Session) -> tuple[Learner, OutboxEvent]:
    learner = add_enquiry(db)
    assert automation.run_enquiry_follow_ups(db, NOW + timedelta(days=1)) == 1
    return learner, event_of(db, messages(db, learner)[0])


# --- Access ---


@pytest.mark.parametrize("headers", [{}, {"X-Service-Key": "wrong"}, {"X-Service-Key": "é"}])
def test_automation_needs_the_service_key(
    client: TestClient, headers: dict[str, str]
) -> None:
    encoded = {name: value.encode() for name, value in headers.items()}
    for path in ("jobs/lesson-reminders", "outbox/dispatch", f"outbox/{uuid4()}/claim"):
        assert client.post(f"/api/v1/automation/{path}", headers=encoded).status_code == 401


def test_service_key_and_staff_token_do_not_work_for_each_other(
    client: TestClient, officer: User
) -> None:
    retry = f"/api/v1/outbox/{uuid4()}/retry"
    assert client.post(retry, headers=SERVICE).status_code == 401
    assert client.post(retry, headers=token(officer.id)).status_code == 404
    job = "/api/v1/automation/jobs/lesson-reminders"
    assert client.post(job, headers=token(officer.id)).status_code == 401


def test_staff_endpoints_reject_other_roles_and_bad_tokens(
    client: TestClient, db: Session, officer: User
) -> None:
    def status(headers: dict[str, str]) -> int:
        return client.get("/api/v1/outbox/failed", headers=headers).status_code

    instructor = add_user(db, UserRole.INSTRUCTOR, "+919800000202")
    assert status(token(officer.id)) == 200
    assert status(token(instructor.id)) == 403
    assert status(token(officer.id, exp=NOW - timedelta(minutes=1))) == 401
    assert status(token(uuid4())) == 401
    unsigned = jwt.encode(
        {"sub": str(officer.id), "exp": NOW + timedelta(hours=1)}, None, algorithm="none"
    )
    assert status({"Authorization": f"Bearer {unsigned}"}) == 401
    officer.is_active = False
    db.flush()
    assert status(token(officer.id)) == 401


# --- Outbox contract ---


def test_replayed_webhook_sends_one_message(
    client: TestClient, db: Session, webhooks: list[httpx.Request]
) -> None:
    learner, event = queue_day_1(db)
    sent: list[dict[str, Any]] = []

    def n8n(webhook: httpx.Request) -> None:
        """What the n8n workflow does with one webhook call."""
        path = f"/api/v1/automation/outbox/{json.loads(webhook.content)['event_id']}"
        message = client.post(f"{path}/claim", headers=SERVICE).json()
        if message["send"]:
            sent.append(message)
            client.post(f"{path}/result", headers=SERVICE, json={"outcome": "SENT"})

    assert outbox.dispatch_due(db) == 1
    request = webhooks[0]
    assert request.headers["X-Webhook-Secret"] == settings.n8n_webhook_secret
    assert event.idempotency_key.encode() in request.content
    assert PHONE.encode() not in request.content

    for _ in range(3):
        n8n(request)

    assert len(sent) == 1
    assert sent[0]["destination"] == EMAIL
    assert sent[0]["channel"] == "EMAIL"
    assert sent[0]["params"] == {"name": "Asha"}
    assert sent[0]["body"].startswith("Hi Asha, ")
    assert event.status == OutboxStatus.DELIVERED
    assert [m.status for m in messages(db, learner)] == [NotificationStatus.SENT]
    assert outbox.dispatch_due(db, NOW + timedelta(days=1)) == 0


def test_replay_while_the_first_one_is_still_sending_gets_nothing(db: Session) -> None:
    _, event = queue_day_1(db)
    assert outbox.claim(db, event.id).send is True
    assert outbox.claim(db, event.id).send is False


def test_same_idempotency_key_queues_once(db: Session) -> None:
    learner = add_enquiry(db)
    first, second = (
        outbox.notify(db, learner, "enquiry_day_1", {"name": "Asha"}, "same-key")
        for _ in range(2)
    )
    assert first is not None and second is None
    count = select(func.count()).where(OutboxEvent.idempotency_key == "same-key:email")
    assert db.scalar(count) == 1


def test_telegram_and_email_are_sent_and_retried_apart(db: Session) -> None:
    learner = add_enquiry(db)
    for _ in range(2):
        outbox.notify(db, learner, "login_code", {"code": "******"}, "code")

    telegram, email = messages(db, learner)
    assert [(m.channel, m.destination) for m in (telegram, email)] == [
        ("TELEGRAM", PHONE),
        ("EMAIL", EMAIL),
    ]
    for message in (telegram, email):
        assert outbox.claim(db, event_of(db, message).id).send
    outbox.report(db, event_of(db, telegram).id, DeliveryOutcome.FAILED, "no Telegram")
    outbox.report(db, event_of(db, email).id, DeliveryOutcome.SENT)
    assert event_of(db, telegram).status == OutboxStatus.PENDING
    assert event_of(db, email).status == OutboxStatus.DELIVERED


def test_telegram_codes_stop_at_the_daily_caps_but_emails_go_on(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def channels(to: Learner, codes: int) -> list[str]:
        return [
            outbox.notify(db, to, "login_code", {"code": "******"}, str(uuid4())).channel
            for _ in range(codes)
        ]

    learner, other = add_enquiry(db), add_enquiry(db, new_phone())
    assert channels(learner, 4) == ["TELEGRAM"] * 3 + ["EMAIL"]
    assert channels(other, 1) == ["TELEGRAM"]

    monkeypatch.setattr(settings, "telegram_codes_per_day", 4)
    assert channels(other, 1) == ["EMAIL"]
    for message in db.scalars(select(Notification)):
        message.created_at -= timedelta(days=1, minutes=1)
    db.flush()
    assert channels(other, 1) == ["TELEGRAM"]


def test_follow_up_waits_until_there_is_an_email(db: Session) -> None:
    learner = add_enquiry(db)
    learner.email = None
    db.flush()
    due = NOW + timedelta(days=1)
    assert automation.run_enquiry_follow_ups(db, due) == 0

    learner.email = EMAIL
    db.flush()
    assert automation.run_enquiry_follow_ups(db, due) == 1


def test_an_old_whatsapp_message_is_not_sent(db: Session) -> None:
    learner, event = queue_day_1(db)
    messages(db, learner)[0].channel = NotificationChannel.WHATSAPP
    db.flush()

    assert outbox.claim(db, event.id).send is False
    assert event.status == OutboxStatus.FAILED


def test_failures_back_off_then_stop_until_staff_retry(
    client: TestClient, db: Session, webhooks: list[httpx.Request], officer: User
) -> None:
    learner, event = queue_day_1(db)
    now = datetime.now(UTC)
    for attempt in range(1, outbox.MAX_ATTEMPTS + 1):
        assert outbox.dispatch_due(db, now) == 1
        assert event.retry_count == attempt
        assert outbox.claim(db, event.id, now).send
        outbox.report(db, event.id, DeliveryOutcome.FAILED, "Meta said no", now)
        # A repeated report must not use up another attempt.
        outbox.report(db, event.id, DeliveryOutcome.FAILED, "Meta said no", now)
        if attempt < outbox.MAX_ATTEMPTS:
            assert event.next_retry_at == now + timedelta(minutes=2**attempt)
            assert outbox.dispatch_due(db, event.next_retry_at - timedelta(seconds=1)) == 0
            now = event.next_retry_at

    assert event.status == OutboxStatus.FAILED
    assert outbox.dispatch_due(db, now + timedelta(days=1)) == 0
    failed = client.get("/api/v1/outbox/failed", headers=token(officer.id)).json()
    assert [(row["id"], row["last_error"]) for row in failed] == [
        (str(event.id), "Meta said no")
    ]

    retry = f"/api/v1/outbox/{event.id}/retry"
    assert client.post(retry, headers=token(officer.id)).status_code == 202
    assert client.post(retry, headers=token(officer.id)).status_code == 409
    audit = db.scalars(select(AuditEvent).where(AuditEvent.entity_id == event.id)).one()
    assert (audit.action, audit.actor_user_id) == ("outbox.retried", officer.id)

    assert outbox.dispatch_due(db) == 1
    assert outbox.claim(db, event.id).send
    outbox.report(db, event.id, DeliveryOutcome.SENT)
    assert messages(db, learner)[0].status == NotificationStatus.SENT


def test_unreachable_n8n_is_logged_and_retried_a_limited_number_of_times(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("n8n is down")

    use_transport(monkeypatch, refuse)
    _, event = queue_day_1(db)
    now = datetime.now(UTC)
    for _ in range(outbox.MAX_ATTEMPTS):
        assert outbox.dispatch_due(db, now) == 0
        assert event.status == OutboxStatus.PENDING
        now = event.next_retry_at
    outbox.dispatch_due(db, now)

    assert event.status == OutboxStatus.FAILED
    assert event.last_error == "Webhook: n8n is down"
    assert event.retry_count == outbox.MAX_ATTEMPTS


@pytest.mark.parametrize("reports_unknown", [True, False])
def test_unknown_delivery_is_never_resent_automatically(
    db: Session, webhooks: list[httpx.Request], reports_unknown: bool
) -> None:
    _, event = queue_day_1(db)
    outbox.dispatch_due(db)
    assert outbox.claim(db, event.id).send
    if reports_unknown:
        outbox.report(db, event.id, DeliveryOutcome.UNKNOWN, "timeout")

    outbox.dispatch_due(db, datetime.now(UTC) + timedelta(hours=1))

    assert event.status == OutboxStatus.FAILED
    assert len(webhooks) == 1
    assert outbox.claim(db, event.id).send is False
    # The report was only late: the message did go out.
    outbox.report(db, event.id, DeliveryOutcome.SENT)
    assert event.status == OutboxStatus.DELIVERED


# --- Enquiry follow-ups ---


def test_website_enquiry_adds_a_number_once_and_is_capped(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    url = "/api/v1/enquiries/public"
    body = {"full_name": "Asha", "phone": new_phone(), "vehicle_pref": "CAR"}
    replies = [client.post(url, json=body) for _ in range(2)]
    assert [reply.status_code for reply in replies] == [202, 202]
    assert replies[0].json() == replies[1].json()
    learner = db.scalars(select(Learner).where(Learner.phone == body["phone"])).one()
    assert learner.status == LearnerStatus.ENQUIRY

    assert client.post(url, json=body | {"phone": "98"}).status_code == 422
    for email in ("asha", "a@example.com,b@example.com", "a@example.com\nBcc: b@example.com"):
        assert client.post(url, json=body | {"email": email}).status_code == 422
    monkeypatch.setattr(automation, "PUBLIC_ENQUIRIES_PER_HOUR", 0)
    assert client.post(url, json=body | {"phone": new_phone()}).status_code == 429


def test_three_follow_ups_then_cold_closed(client: TestClient, db: Session, officer: User) -> None:
    response = client.post(
        "/api/v1/enquiries",
        headers=token(officer.id),
        json={"full_name": " Asha ", "phone": PHONE, "email": EMAIL},
    )
    assert response.status_code == 201
    learner = db.get_one(Learner, UUID(response.json()["id"]))
    start = datetime.now(UTC)

    sent = []
    for day in range(0, 23):
        now = start + timedelta(days=day)
        # Twice a day, to show that repeating the job adds nothing.
        for _ in range(2):
            automation.run_enquiry_follow_ups(db, now)
        for message in messages(db, learner):
            if message.status == NotificationStatus.PENDING:
                event = event_of(db, message)
                assert outbox.claim(db, event.id, now).send
                outbox.report(db, event.id, DeliveryOutcome.SENT, now=now)
                sent.append((day, event.payload["template"]))
        db.flush()
        expected = LearnerStatus.ENQUIRY if day < 21 else LearnerStatus.COLD_CLOSED
        assert learner.status == expected, day

    assert sent == [(1, "enquiry_day_1"), (7, "enquiry_week_1"), (14, "enquiry_week_2")]


def test_enquiry_is_not_closed_if_the_last_follow_up_never_went_out(db: Session) -> None:
    learner = add_enquiry(db)
    for day in (1, 7, 14, 60):
        automation.run_enquiry_follow_ups(db, NOW + timedelta(days=day))
    assert learner.status == LearnerStatus.ENQUIRY


@pytest.mark.parametrize("status", [LearnerStatus.TRIAL, LearnerStatus.ENROLLED])
def test_converted_learner_gets_no_more_follow_ups(
    db: Session, status: LearnerStatus
) -> None:
    learner, event = queue_day_1(db)
    learner.status = status
    db.flush()

    # Already queued, not sent yet: it must not go out either.
    assert outbox.claim(db, event.id).send is False
    for day in (7, 14, 30):
        assert automation.run_enquiry_follow_ups(db, NOW + timedelta(days=day)) == 0

    assert len(messages(db, learner)) == 1
    assert learner.status == status
    assert {log.stop_reason for log in logs(db, learner).values()} == {
        FollowUpStopReason.CONVERTED
    }


def test_opt_out_stops_everyone_on_that_phone(client: TestClient, db: Session) -> None:
    learner, event = queue_day_1(db)
    sibling, stranger = add_enquiry(db), add_enquiry(db, "+919800000124")

    response = client.post(
        "/api/v1/automation/opt-outs", headers=SERVICE, json={"phone": PHONE}
    )

    assert response.json() == {"learners": 2}
    assert outbox.claim(db, event.id).send is False
    assert automation.run_enquiry_follow_ups(db, NOW + timedelta(days=14)) == 1
    assert len(messages(db, stranger)) == 1
    assert messages(db, sibling) == []
    for person in (learner, sibling):
        assert {log.stop_reason for log in logs(db, person).values()} == {
            FollowUpStopReason.OPTED_OUT
        }


def test_after_an_outage_only_the_latest_follow_up_is_sent(db: Session) -> None:
    learner = add_enquiry(db)
    assert automation.run_enquiry_follow_ups(db, NOW + timedelta(days=8)) == 1
    steps = logs(db, learner)
    assert steps[FollowUpStep.DAY_1].stop_reason == FollowUpStopReason.SUPERSEDED
    assert steps[FollowUpStep.WEEK_1].notification_id is not None
    assert steps[FollowUpStep.WEEK_2].stop_reason is None


# --- Licence alerts ---


def add_licence(db: Session, status: RtoStatus = RtoStatus.WAITING) -> RtoCase:
    seed_packages(db)
    package = db.scalars(select(Package).where(Package.code == "CAR_LEARNER")).one()
    learner = Learner(full_name="Ravi", phone=PHONE, email=EMAIL, status=LearnerStatus.ENROLLED)
    db.add(learner)
    db.flush()
    enrollment = new_enrollment(learner.id, package)
    db.add(enrollment)
    db.flush()
    case = RtoCase(
        enrollment_id=enrollment.id,
        status=status,
        ll_issue_date=date(2030, 1, 1),
        ll_eligibility_date=date(2030, 1, 31),
        ll_expiry_date=date(2030, 7, 1),
    )
    db.add(case)
    db.flush()
    return case


def alerts_on(db: Session, day: date) -> list[str]:
    """Templates queued at 00:30 in Pune, which is still the day before in UTC."""
    before = set(db.scalars(select(OutboxEvent.id)))
    local = datetime(day.year, day.month, day.day, 0, 30, tzinfo=automation.SCHOOL_TIMEZONE)
    automation.run_licence_alerts(db, local.astimezone(UTC))
    events = db.scalars(select(OutboxEvent).where(OutboxEvent.id.not_in(before)))
    return sorted(event.payload["template"] for event in events)


def test_licence_alerts_go_to_learner_and_office_once(db: Session, officer: User) -> None:
    add_user(db, UserRole.OWNER, "+919800000203")
    add_user(db, UserRole.INSTRUCTOR, "+919800000204")
    add_licence(db)

    assert alerts_on(db, date(2030, 1, 30)) == []
    assert alerts_on(db, date(2030, 1, 31)) == ["ll_eligible"] + ["ll_eligible_staff"] * 2
    assert alerts_on(db, date(2030, 2, 1)) == []
    assert alerts_on(db, date(2030, 5, 31)) == []
    assert alerts_on(db, date(2030, 6, 1)) == ["ll_expiring"] + ["ll_expiring_staff"] * 2
    assert alerts_on(db, date(2030, 6, 2)) == []


@pytest.mark.parametrize("status", [RtoStatus.PASSED, RtoStatus.EXPIRED])
def test_no_licence_alert_after_the_case_is_over(
    db: Session, officer: User, status: RtoStatus
) -> None:
    add_licence(db, status)
    assert alerts_on(db, date(2030, 1, 31)) == []
    assert alerts_on(db, date(2030, 6, 1)) == []


# --- Lessons and breakdowns ---


def add_lesson(db: Session, start: datetime, slot: int = 0) -> Lesson:
    seed_sample_fleet(db)
    vehicles = db.scalars(select(Vehicle.id).order_by(Vehicle.name)).all()
    instructors = db.scalars(select(Instructor.id).order_by(Instructor.id)).all()
    learner = Learner(full_name="Meera", phone=PHONE, email=EMAIL, status=LearnerStatus.TRIAL)
    reservation = Reservation(
        reservation_type=ReservationType.LESSON,
        vehicle_id=vehicles[slot],
        instructor_id=instructors[slot],
        start_at=start,
        end_at=start + timedelta(minutes=45),
    )
    db.add_all([learner, reservation])
    db.flush()
    lesson = Lesson(
        reservation_id=reservation.id,
        learner_id=learner.id,
        lesson_type=LessonType.TRIAL,
    )
    db.add(lesson)
    db.flush()
    return lesson


def test_reminder_goes_out_the_day_before_and_not_after_a_cancellation(
    db: Session,
) -> None:
    pune = automation.SCHOOL_TIMEZONE
    first = add_lesson(db, datetime(2030, 3, 10, 6, 0, tzinfo=pune), 0)
    cancelled = add_lesson(db, datetime(2030, 3, 10, 19, 0, tzinfo=pune), 1)
    add_lesson(db, datetime(2030, 3, 11, 6, 0, tzinfo=pune), 2)
    evening = datetime(2030, 3, 9, 18, 0, tzinfo=pune)

    assert automation.run_lesson_reminders(db, evening) == 2
    assert automation.run_lesson_reminders(db, evening) == 0

    cancelled.status = SessionStatus.CANCELLED
    cancelled.cancelled_at = NOW
    db.flush()
    for lesson, expected in ((first, True), (cancelled, False)):
        message = messages(db, db.get_one(Learner, lesson.learner_id))[0]
        assert outbox.claim(db, message.outbox_event_id).send is expected

    reservation = db.get_one(Reservation, first.reservation_id)
    reservation.start_at += timedelta(hours=1)
    reservation.end_at += timedelta(hours=1)
    db.flush()
    assert automation.run_lesson_reminders(db, evening) == 1


def test_summary_has_the_public_note_and_never_the_internal_one(db: Session) -> None:
    start = datetime(2030, 3, 10, 6, 0, tzinfo=UTC)
    notes = ["Good clutch control.\n\nPractise parking.", None, "  "]
    for slot, public_note in enumerate(notes):
        lesson = add_lesson(db, start, slot)
        lesson.status = SessionStatus.COMPLETED
        db.add(
            LessonScorecard(
                lesson_id=lesson.id, public_note=public_note, internal_note="SECRET"
            )
        )
    db.flush()

    assert automation.run_lesson_summaries(db, NOW) == 1
    assert automation.run_lesson_summaries(db, NOW) == 0

    event = db.scalars(
        select(OutboxEvent).where(OutboxEvent.idempotency_key.like("lesson-summary:%"))
    ).one()
    message = outbox.claim(db, event.id)
    assert message.params["note"] == "Good clutch control. Practise parking."
    body = db.scalar(
        select(Notification.body).where(Notification.outbox_event_id == event.id)
    )
    assert "SECRET" not in f"{event.payload} {message} {body}"


def test_breakdown_reaches_learners_only_after_an_officer_confirms(
    client: TestClient, db: Session, officer: User
) -> None:
    lesson = add_lesson(db, NOW + timedelta(hours=2))
    learner = db.get_one(Learner, lesson.learner_id)
    reservation = db.get_one(Reservation, lesson.reservation_id)
    driver = add_user(db, UserRole.INSTRUCTOR, "+919800000205")

    response = client.post(
        "/api/v1/breakdowns",
        headers=token(driver.id),
        json={"vehicle_id": str(reservation.vehicle_id), "description": "Won't start"},
    )
    assert response.status_code == 201
    office = db.scalars(select(Notification).where(Notification.user_id == officer.id))
    assert "SOS" in office.one().body
    assert messages(db, learner) == []

    url = f"/api/v1/breakdowns/{response.json()['id']}/confirm"
    body = {"reservation_ids": [str(reservation.id)]}

    def confirm(user: User) -> httpx.Response:
        return client.post(url, headers=token(user.id), json=body)

    assert client.post(url, headers=SERVICE, json=body).status_code == 401
    assert confirm(driver).status_code == 403
    assert messages(db, learner) == []

    assert confirm(officer).json() == {"queued": 1}
    assert confirm(officer).json() == {"queued": 0}
    assert "wait for our call" in messages(db, learner)[0].body

    new_car = db.scalars(select(Vehicle).order_by(Vehicle.name).offset(5)).first()
    assert new_car is not None
    reservation.vehicle_id = new_car.id
    db.flush()
    assert confirm(officer).json() == {"queued": 1}
    assert any(f"now in {new_car.name}" in m.body for m in messages(db, learner))

    reservation.is_active = False
    db.flush()
    assert confirm(officer).status_code == 409


def test_an_event_without_a_message_does_not_stop_the_messages(
    db: Session, webhooks: list[httpx.Request]
) -> None:
    other = OutboxEvent(
        event_type="enrollment.created",
        payload={},
        idempotency_key="other",
        next_retry_at=NOW,
        retry_count=outbox.MAX_ATTEMPTS,
    )
    db.add(other)
    db.flush()
    learner = add_enquiry(db)
    outbox.notify(db, learner, "enquiry_day_1", {"name": "Asha"}, "message")

    assert outbox.dispatch_due(db) == 1
    assert json.loads(webhooks[0].content)["idempotency_key"] == "message:email"
