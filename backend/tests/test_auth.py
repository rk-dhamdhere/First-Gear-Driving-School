import re
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.main import app
from app.models import AuditEvent, Notification, OtpSession, OutboxEvent
from app.models.identity import UserRole
from app.core.security import otp_code
from app.services import outbox
from tests.conftest import add_learner, add_user, auth, new_phone

OTP = "/api/v1/auth/otp"


def latest(db: Session, phone: str) -> OtpSession:
    return db.scalars(
        select(OtpSession)
        .where(OtpSession.phone == phone)
        .order_by(OtpSession.created_at.desc())
    ).first()


def ask_code(api: TestClient, db: Session, phone: str) -> str:
    assert api.post(f"{OTP}/request", json={"phone": phone}).status_code == 202
    return otp_code(latest(db, phone).id)


def verify(api: TestClient, phone: str, code: str) -> Response:
    return api.post(f"{OTP}/verify", json={"phone": phone, "code": code})


def age_sessions(db: Session, phone: str, by: timedelta) -> None:
    db.execute(
        update(OtpSession)
        .where(OtpSession.phone == phone)
        .values(
            created_at=OtpSession.created_at - by, expires_at=OtpSession.expires_at - by
        )
        .execution_options(synchronize_session=False)
    )
    db.commit()


def otp_events(db: Session, phone: str) -> list[OutboxEvent]:
    return db.scalars(
        select(OutboxEvent)
        .join(Notification, Notification.outbox_event_id == OutboxEvent.id)
        .where(Notification.destination == phone)
    ).all()


def test_login_works_once_per_code_and_is_recorded(
    api: TestClient, db: Session
) -> None:
    user = add_user(db, UserRole.OFFICER)
    code = ask_code(api, db, user.phone)

    response = verify(api, user.phone, code)

    assert response.status_code == 200
    assert response.json()["user"]["role"] == "OFFICER"
    headers = {"Authorization": f"Bearer {response.json()['access_token']}"}
    assert api.get("/api/v1/learners", headers=headers).status_code == 200
    assert verify(api, user.phone, code).status_code == 401
    assert db.scalars(
        select(AuditEvent.action).where(AuditEvent.entity_id == user.id)
    ).all() == ["auth.login"]


def test_code_is_filled_in_only_when_n8n_claims_it(
    api: TestClient, db: Session
) -> None:
    phone = add_user(db, UserRole.OFFICER).phone
    code = ask_code(api, db, phone)
    (event,) = otp_events(db, phone)
    stored = db.scalars(
        select(Notification).where(Notification.outbox_event_id == event.id)
    ).one()
    assert code not in f"{event.payload} {stored.body}"

    claimed = outbox.claim(db, event.id)

    assert (claimed.channel, claimed.destination) == ("TELEGRAM", phone)
    assert (claimed.template, claimed.params) == ("login_code", {"code": code})
    assert verify(api, phone, code).status_code == 200


def test_login_code_is_also_emailed(api: TestClient, db: Session) -> None:
    user = add_user(db, UserRole.OFFICER)

    code = ask_code(api, db, user.phone)

    assert len(otp_events(db, user.phone)) == 1
    (event,) = otp_events(db, user.email)
    claimed = outbox.claim(db, event.id)
    assert claimed.channel == "EMAIL"
    assert claimed.body.startswith(f"{code} is your FirstGear login code.")


def test_a_used_or_expired_code_is_not_sent(api: TestClient, db: Session) -> None:
    used, expired = (add_user(db, UserRole.OFFICER).phone for _ in range(2))
    verify(api, used, ask_code(api, db, used))
    ask_code(api, db, expired)
    age_sessions(db, expired, timedelta(minutes=5))

    for phone in (used, expired):
        (event,) = otp_events(db, phone)
        assert outbox.claim(db, event.id).send is False


def test_unknown_phone_gets_the_same_answer_but_no_message(
    api: TestClient, db: Session
) -> None:
    known, unknown = add_user(db, UserRole.OWNER).phone, new_phone()

    answers = [
        api.post(f"{OTP}/request", json={"phone": phone}) for phone in (known, unknown)
    ]

    assert answers[0].status_code == answers[1].status_code == 202
    assert answers[0].json() == answers[1].json()
    assert otp_events(db, unknown) == []
    assert verify(api, unknown, otp_code(latest(db, unknown).id)).status_code == 401


def test_code_is_dead_after_five_wrong_guesses(api: TestClient, db: Session) -> None:
    phone = add_user(db, UserRole.OWNER).phone
    code = ask_code(api, db, phone)
    wrong = f"{(int(code) + 1) % 1_000_000:06}"

    for _ in range(5):
        assert verify(api, phone, wrong).status_code == 401

    assert verify(api, phone, code).status_code == 401


def test_expired_code_is_rejected(api: TestClient, db: Session) -> None:
    phone = add_user(db, UserRole.OWNER).phone
    code = ask_code(api, db, phone)
    age_sessions(db, phone, timedelta(minutes=5))

    assert verify(api, phone, code).status_code == 401


def test_code_requests_are_rate_limited(api: TestClient, db: Session) -> None:
    phone = new_phone()
    ask_code(api, db, phone)
    too_soon = api.post(f"{OTP}/request", json={"phone": phone})
    for _ in range(4):
        age_sessions(db, phone, timedelta(minutes=2))
        ask_code(api, db, phone)
    age_sessions(db, phone, timedelta(minutes=2))

    assert too_soon.status_code == 429
    assert 0 < int(too_soon.headers["Retry-After"]) <= 61
    assert api.post(f"{OTP}/request", json={"phone": phone}).status_code == 429


def test_a_code_sent_twice_at_once_logs_in_once(api: TestClient, db: Session) -> None:
    phone = add_user(db, UserRole.OWNER).phone
    code = ask_code(api, db, phone)

    with ThreadPoolExecutor(8) as pool:
        answers = list(pool.map(lambda _: verify(api, phone, code), range(8)))

    assert sorted(answer.status_code for answer in answers) == [200] + [401] * 7


@pytest.mark.parametrize("phone", ["9876543210", "+91 98765", "+0123456789", ""])
def test_phone_must_be_e164(api: TestClient, phone: str) -> None:
    assert api.post(f"{OTP}/request", json={"phone": phone}).status_code == 422


def test_bad_tokens_and_deactivated_users_are_rejected(
    api: TestClient, db: Session
) -> None:
    user = add_user(db, UserRole.OWNER)
    hour = timedelta(hours=1)
    claims = {"sub": str(user.id), "exp": datetime.now(UTC) + hour}
    expired = claims | {"exp": datetime.now(UTC) - hour}
    bad_tokens = [
        jwt.encode(claims, "x" * 32, "HS256"),
        jwt.encode(claims, None, "none"),
        jwt.encode(expired, settings.jwt_secret, "HS256"),
        jwt.encode({"sub": str(user.id)}, settings.jwt_secret, "HS256"),
        "garbage",
    ]

    def status(headers: dict[str, str]) -> int:
        return api.get("/api/v1/learners", headers=headers).status_code

    assert [status({"Authorization": f"Bearer {t}"}) for t in bad_tokens] == [401] * 5
    headers = auth(user)
    assert status(headers) == 200
    user.is_active = False
    db.commit()
    assert status(headers) == 401


PUBLIC = {
    "/api/v1/health",
    "/api/v1/health/db",
    "/api/v1/health/live",
    "/api/v1/health/ready",
    "/api/v1/auth/otp/request",
    "/api/v1/auth/otp/verify",
    "/api/v1/enquiries/public",
    "/api/v1/packages/public",
    # The secret token is the key; the gateway signs its webhook.
    "/api/v1/passports/{token}",
    "/api/v1/webhooks/payments/{provider}",
}
ANY_ID = "00000000-0000-0000-0000-000000000000"
OPERATIONS = [
    (method, path)
    for path, methods in app.openapi()["paths"].items()
    for method in methods
    if path not in PUBLIC
]


@pytest.mark.parametrize(("method", "path"), OPERATIONS)
def test_every_endpoint_needs_a_login(api: TestClient, method: str, path: str) -> None:
    url = re.sub(r"{\w+}", ANY_ID, path)

    assert api.request(method, url, json={}).status_code == 401


LEARNER = "/api/v1/learners/{learner_id}"
SOON = "2031-01-06T10:00:00+05:30"
RTO_DUTY = {
    "enrollment_id": ANY_ID,
    "instructor_id": ANY_ID,
    "start_at": SOON,
    "duration_min": 60,
}
BLOCK = {
    "reservation_type": "MAINTENANCE",
    "vehicle_id": ANY_ID,
    "start_at": SOON,
    "end_at": "2031-01-06T11:00:00+05:30",
}
ONCE = {"idempotency_key": ANY_ID}
PAYMENT = ONCE | {"enrollment_id": ANY_ID, "amount": 1, "method": "CASH"}
REFUND = ONCE | {"amount": -1, "reason": "x"}
INVOICE = ONCE | {
    "enrollment_id": ANY_ID,
    "school_fee_amount": 1,
    "govt_licence_fee_amount": 0,
}
VEHICLE = {
    "name": "A",
    "registration_number": "A",
    "vehicle_type": "CAR",
    "model": "A",
}
STAFF_ONLY = [
    ("post", "/api/v1/learners", {"full_name": "A", "phone": "+919800000000"}),
    ("patch", LEARNER, {"full_name": "Changed"}),
    ("post", f"{LEARNER}/login", {}),
    ("post", f"{LEARNER}/parents", {"full_name": "A", "phone": "+919800000000"}),
    ("post", f"{LEARNER}/documents/{ANY_ID}/review", {"status": "VERIFIED"}),
    ("post", f"{LEARNER}/enrollments", {"package_id": ANY_ID}),
    ("post", "/api/v1/enrollments", {"package_id": ANY_ID}),
    ("post", f"/api/v1/bookings/{ANY_ID}/start", {}),
    ("post", f"/api/v1/bookings/{ANY_ID}/complete", {}),
    ("post", "/api/v1/fleet/vehicles", VEHICLE),
    ("patch", f"/api/v1/fleet/vehicles/{ANY_ID}", {"name": "A"}),
    ("get", "/api/v1/fleet/maintenance", None),
    ("get", "/api/v1/fleet/fuel-records", None),
    ("post", f"/api/v1/breakdowns/{ANY_ID}/resolve", {}),
    ("post", f"{LEARNER}/rto-duty", RTO_DUTY),
    ("post", "/api/v1/reservations", BLOCK),
    ("post", f"{LEARNER}/rto-cases", {"enrollment_id": ANY_ID}),
    ("put", f"{LEARNER}/rto-cases/{ANY_ID}/licence", {"issue_date": "2031-01-06"}),
    ("put", f"{LEARNER}/rto-cases/{ANY_ID}/practice-car", {"vehicle_id": ANY_ID}),
    ("post", f"{LEARNER}/rto-cases/{ANY_ID}/result", {"passed": True}),
    ("post", f"{LEARNER}/invoices", INVOICE),
    ("post", f"{LEARNER}/payments", PAYMENT),
    ("post", f"{LEARNER}/payments/{ANY_ID}/adjustments", REFUND),
]


@pytest.mark.parametrize(("method", "path", "body"), STAFF_ONLY)
@pytest.mark.parametrize(
    "role", [UserRole.INSTRUCTOR, UserRole.LEARNER, UserRole.PARENT]
)
def test_office_actions_are_denied_to_other_roles(
    api: TestClient, db: Session, role: UserRole, method: str, path: str, body: dict
) -> None:
    user = add_user(db, role)
    # For a learner this is their own record, so only the role can be the reason.
    learner = add_learner(db, user if role is UserRole.LEARNER else None)

    response = api.request(
        method, path.format(learner_id=learner.id), json=body, headers=auth(user)
    )

    assert response.status_code == 403


def test_parent_sees_a_learner_only_while_consent_stands(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    learner_user = add_user(db, UserRole.LEARNER)
    parent = add_user(db, UserRole.PARENT)
    learner = add_learner(db, learner_user)
    other = add_learner(db)
    url = f"/api/v1/learners/{learner.id}"
    contact = {"full_name": "Parent", "phone": parent.phone}

    def parent_sees() -> list[str]:
        seen = api.get("/api/v1/learners", headers=auth(parent)).json()
        opens = [
            str(x.id)
            for x in (learner, other)
            if api.get(f"/api/v1/learners/{x.id}", headers=auth(parent)).status_code
            == 200
        ]
        assert [x["id"] for x in seen] == opens
        return opens

    link = api.post(f"{url}/parents", json=contact, headers=officer)
    assert link.status_code == 201
    assert api.post(f"{url}/parents", json=contact, headers=officer).status_code == 409
    link_url = f"{url}/parents/{link.json()['id']}"

    # Nobody can consent on the learner's behalf.
    for headers in (officer, auth(parent)):
        assert api.post(f"{link_url}/consent", headers=headers).status_code == 403
    assert parent_sees() == []

    granted = api.post(f"{link_url}/consent", headers=auth(learner_user))
    assert granted.json()["consent_granted_by_learner"] is True
    assert parent_sees() == [str(learner.id)]

    assert api.delete(link_url, headers=auth(learner_user)).status_code == 204
    assert parent_sees() == []
    again = api.post(f"{link_url}/consent", headers=auth(learner_user))
    assert again.status_code == 404
    actions = select(AuditEvent.action).where(AuditEvent.entity_id == link.json()["id"])
    assert set(db.scalars(actions)) == {
        "parent_link.requested",
        "parent_link.consent_granted",
        "parent_link.revoked",
    }


def test_staff_phone_cannot_be_linked_as_a_parent(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    owner = add_user(db, UserRole.OWNER)

    response = api.post(
        f"/api/v1/learners/{add_learner(db).id}/parents",
        json={"full_name": "X", "phone": owner.phone},
        headers=officer,
    )

    assert response.status_code == 409
