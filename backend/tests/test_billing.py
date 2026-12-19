from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import uuid4

import pytest
from httpx import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.v1.endpoints.billing import _invoice_number
from app.core.config import settings
from app.models import (
    AuditEvent,
    Enrollment,
    InternalNotification,
    Invoice,
    Notification,
    OutboxEvent,
    Payment,
)
from app.models.identity import UserRole
from app.models.onboarding import EnrollmentStatus
from app.services.kpis import outstanding_dues
from tests.conftest import add_user, auth
from tests.test_differentiators import deliver_razorpay, razorpay
from tests.test_reservations import API, Desk, desk, enroll  # noqa: F401


class Till:
    def __init__(self, desk: Desk) -> None:
        self.desk = desk
        self.url = f"{API}/learners/{desk.learner.id}"

    def post(self, path: str, headers=None, **body: Any) -> Response:
        body = {"idempotency_key": str(uuid4())} | body
        return self.desk.api.post(
            f"{self.url}/{path}", json=body, headers=headers or self.desk.headers
        )

    def pay(self, amount: Any, method: str = "CASH", **body: Any) -> Response:
        enrollment = str(self.desk.enrollment.id)
        body = {"enrollment_id": enrollment, "amount": amount, "method": method} | body
        return self.post("payments", **body)

    def invoice(self, school: Any, govt: Any, **body: Any) -> Response:
        enrollment = str(self.desk.enrollment.id)
        fees = {"school_fee_amount": school, "govt_licence_fee_amount": govt}
        return self.post("invoices", **{"enrollment_id": enrollment} | fees | body)

    def adjust(self, payment: dict, amount: Any, **body: Any) -> Response:
        body = {"amount": amount, "reason": "Course stopped"} | body
        return self.post(f"payments/{payment['id']}/adjustments", **body)

    def billing(self, headers=None) -> Response:
        return self.desk.api.get(
            f"{self.url}/billing", headers=headers or self.desk.headers
        )


@pytest.fixture
def till(desk: Desk) -> Till:  # noqa: F811
    return Till(desk)


def templates(db: Session, till: Till) -> list[str]:
    return sorted(
        db.scalars(
            select(OutboxEvent.payload["template"].astext)
            .join(Notification, Notification.outbox_event_id == OutboxEvent.id)
            .where(Notification.learner_id == till.desk.learner.id)
        )
    )


def test_split_payment_settles_an_invoice_with_separate_government_fee(
    till: Till, db: Session
) -> None:
    invoice = till.invoice("7500.00", "1000.00").json()
    assert invoice["gst_amount"] == "1350.00"  # 18% of the school fee only.
    assert invoice["govt_licence_fee_amount"] == "1000.00"
    assert invoice["total_amount"] == "9850.00"

    assert till.pay("5000").status_code == 201
    upi = till.pay("4850", "UPI", reference="123456789012").json()
    assert till.adjust(upi, "-850.50").status_code == 201

    for headers in (till.desk.headers, auth(till.desk.user)):
        bill = till.billing(headers).json()
        assert (bill["invoiced"], bill["received"]) == ("9850.00", "8999.50")
        assert bill["due"] == "850.50"
    assert bill["payments"][1]["adjustments"][0]["amount"] == "-850.50"
    assert till.billing(auth(add_user(db, UserRole.LEARNER))).status_code == 403
    assert till.billing(auth(add_user(db, UserRole.INSTRUCTOR))).status_code == 403
    assert templates(db, till) == ["payment_received"] * 2 + ["payment_refunded"]


def test_gst_is_rounded_to_the_paisa(till: Till) -> None:
    # 18% of 0.25 is 0.045, which rounds up.
    assert till.invoice("0.25", 0).json()["gst_amount"] == "0.05"


def test_refunds_stay_within_the_payment(till: Till) -> None:
    payment = till.pay(1000).json()

    assert till.adjust(payment, -600).status_code == 201
    assert till.adjust(payment, "-400.01").status_code == 409
    assert till.adjust(payment, 0).status_code == 409
    # Undoing a refund works, but a payment never grows beyond what was paid.
    assert till.adjust(payment, "600.01").status_code == 409
    assert till.adjust(payment, 600).status_code == 201
    assert till.adjust(payment, -1000).status_code == 201
    assert till.adjust(payment, "-0.01").status_code == 409


def test_payment_cannot_exceed_the_agreed_or_invoiced_balance(
    till: Till,
) -> None:
    agreed = str(till.desk.enrollment.agreed_price)
    assert till.pay(agreed).status_code == 201
    assert till.pay("0.01").status_code == 409


def test_a_licence_fee_invoice_does_not_block_the_course_payments(till: Till) -> None:
    agreed = till.desk.enrollment.agreed_price
    assert till.invoice(0, "1000.00").status_code == 201
    assert till.billing().json()["due"] == str(agreed + 1000)

    # The fee, half the course on joining, and half before test day.
    for amount in ("1000.00", str(agreed / 2), str(agreed / 2)):
        assert till.pay(amount).status_code == 201
    assert till.billing().json()["due"] == "0.00"
    assert till.pay("0.01").status_code == 409

    # Invoicing the course afterwards adds only its GST to what is owed.
    gst = till.invoice(str(agreed), 0).json()["gst_amount"]
    assert till.billing().json()["due"] == gst
    assert till.pay(gst).status_code == 201
    assert till.pay("0.01").status_code == 409


def test_uninvoiced_billing_uses_the_enrollment_agreement_for_due(
    till: Till,
) -> None:
    bill = till.billing().json()

    assert bill["invoiced"] == "0.00"
    assert bill["due"] == str(till.desk.enrollment.agreed_price)


def test_payment_receipt_is_retrievable_by_authorized_staff(till: Till) -> None:
    payment = till.pay("125.50", "UPI", reference="upi-ref-123").json()
    receipt = till.desk.api.get(
        f"{API}/receipts/{payment['id']}",
        headers=till.desk.headers,
    )

    assert receipt.status_code == 200
    assert receipt.json()["payment_id"] == payment["id"]
    assert receipt.json()["amount"] == "125.50"
    assert receipt.json()["receipt_number"].startswith("FG-R-")


def test_simultaneous_refunds_cannot_exceed_the_payment(till: Till) -> None:
    payment = till.pay(1000).json()

    with ThreadPoolExecutor(5) as pool:
        answers = list(pool.map(lambda _: till.adjust(payment, -400), range(5)))

    assert sorted(a.status_code for a in answers) == [201] * 2 + [409] * 3


def test_retries_add_nothing_and_reused_keys_are_refused(
    till: Till, db: Session
) -> None:
    key = {"idempotency_key": str(uuid4())}

    with ThreadPoolExecutor(5) as pool:
        paid = list(pool.map(lambda _: till.pay(500, **key), range(5)))
    billed = [till.invoice(500, 0, **key) for _ in range(2)]
    refunds = [till.adjust(paid[0].json(), -100, **key) for _ in range(2)]

    for answers in (paid, billed, refunds):
        assert {a.status_code for a in answers} == {201}
        assert len({a.json()["id"] for a in answers}) == 1
    bill = till.billing().json()
    assert (bill["invoiced"], bill["received"]) == ("590.00", "400.00")
    assert till.pay(501, **key).status_code == 409
    assert till.invoice(501, 0, **key).status_code == 409
    assert till.adjust(paid[0].json(), -101, **key).status_code == 409
    assert templates(db, till) == ["payment_received", "payment_refunded"]


def test_invoice_numbers_have_no_gaps_even_at_once(till: Till, db: Session) -> None:
    # Different learners, so no learner lock queues them up.
    desk = till.desk
    tills = [Till(Desk(desk.api, db, desk.headers)) for _ in range(6)]

    with ThreadPoolExecutor(6) as pool:
        answers = list(pool.map(lambda t: t.invoice(100, 0), tills))

    numbers = sorted(int(a.json()["invoice_number"].split("/")[-1]) for a in answers)
    assert numbers == list(range(numbers[0], numbers[0] + 6))
    assert numbers[-1] == db.scalar(select(func.count(Invoice.id)))


@pytest.mark.parametrize(
    ("day", "prefix"),
    [(date(2031, 3, 31), "FG/2030-31/0001"), (date(2031, 4, 1), "FG/2031-32/0001")],
)
def test_invoice_numbers_restart_in_april(db: Session, day: date, prefix: str) -> None:
    assert _invoice_number(db, day) == prefix


def test_bad_amounts_and_missing_references_are_refused(till: Till) -> None:
    assert till.pay(0).status_code == 422
    assert till.pay("10.001").status_code == 422
    assert till.pay(-5).status_code == 422
    assert till.pay(10, "UPI").status_code == 422
    assert till.invoice(0, 0).status_code == 422
    assert till.invoice(-1, 5).status_code == 422


def test_money_stays_with_its_own_learner(till: Till, db: Session) -> None:
    desk = till.desk
    other = Till(Desk(desk.api, db, desk.headers))
    payment = till.pay(100).json()

    assert other.adjust(payment, -100).status_code == 404
    mine = str(desk.enrollment.id)
    assert other.pay(100, enrollment_id=mine).status_code == 404
    assert other.invoice(100, 0, enrollment_id=mine).status_code == 404
    rows = select(func.count()).where(Payment.enrollment_id == desk.enrollment.id)
    assert db.scalar(rows) == 1


def test_gateway_payment_is_on_the_bill_and_can_be_refunded(
    till: Till, monkeypatch: pytest.MonkeyPatch
) -> None:
    secret = "test-gateway-secret"
    monkeypatch.setattr(settings, "razorpay_test_webhook_secret", secret)
    api = till.desk.api
    link = api.post(
        f"{API}/enrollments/{till.desk.enrollment.id}/payment-links",
        json={"provider": "RAZORPAY", "amount": "500.50"},
        headers=till.desk.headers,
    ).json()
    hook = razorpay(link["id"], f"pay_{uuid4().hex}")
    for status in ("recorded", "duplicate"):
        assert deliver_razorpay(api, secret, hook).json()["status"] == status

    (payment,) = till.billing().json()["payments"]
    assert payment["amount"] == "500.50"
    assert till.adjust(payment, "-500.51").status_code == 409
    assert till.adjust(payment, "-500.50").status_code == 201
    assert till.billing().json()["received"] == "0.00"


@pytest.mark.parametrize("paid_at_desk", ["7300.00", "7500.00"])
def test_online_overpayment_is_recorded_and_staff_are_told(
    till: Till, db: Session, monkeypatch: pytest.MonkeyPatch, paid_at_desk: str
) -> None:
    secret, txn_id = "test-gateway-secret", f"pay_{uuid4().hex}"
    monkeypatch.setattr(settings, "razorpay_test_webhook_secret", secret)
    api = till.desk.api
    link = api.post(
        f"{API}/enrollments/{till.desk.enrollment.id}/payment-links",
        json={"provider": "RAZORPAY", "amount": "500.50"},
        headers=till.desk.headers,
    ).json()
    # The learner also pays at the desk before using the link.
    assert till.pay(paid_at_desk).status_code == 201
    excess = Decimal(paid_at_desk) + Decimal("500.50") - Decimal("7500.00")

    hook = razorpay(link["id"], txn_id)
    with ThreadPoolExecutor(4) as pool:
        answers = list(
            pool.map(lambda _: deliver_razorpay(api, secret, hook).json(), range(4))
        )
    assert sorted(a["status"] for a in answers) == ["duplicate"] * 3 + ["recorded"]

    payment = db.scalars(select(Payment).where(Payment.provider_txn_id == txn_id)).one()
    assert payment.amount == Decimal("500.50")
    audit = db.scalars(select(AuditEvent).where(AuditEvent.entity_id == payment.id)).one()
    assert audit.action == "payment.reconciliation_exception"
    assert audit.details["provider_txn_id"] == txn_id
    assert audit.details["excess"] == str(excess)
    notices = db.scalars(
        select(InternalNotification).where(InternalNotification.entity_id == payment.id)
    ).all()
    assert sorted(n.audience_role for n in notices) == ["OFFICER", "OWNER"]

    def seen_by(role: UserRole) -> list[str]:
        listed = api.get(f"{API}/notifications", headers=auth(add_user(db, role))).json()
        return [n["body"] for n in listed if n["entity_id"] == str(payment.id)]

    for role in (UserRole.OFFICER, UserRole.OWNER):
        (body,) = seen_by(role)
        assert txn_id in body and f"{excess:,.2f}" in body
    assert seen_by(UserRole.INSTRUCTOR) == seen_by(UserRole.LEARNER) == []

    report = api.get(f"{API}/payments/reconciliation", headers=till.desk.headers).json()
    (item,) = [i for i in report["items"] if i["payment_link_id"] == link["id"]]
    assert (item["status"], item["transaction_reference"]) == ("OVER_BALANCE", txn_id)

    # The bill shows the credit, takes no more money, and a linked refund settles it.
    assert till.billing().json()["due"] == str(-excess)
    assert till.pay("0.01").status_code == 409
    assert till.adjust({"id": payment.id}, str(-excess)).status_code == 201
    assert till.billing().json()["due"] == "0.00"


def test_extras_are_owed_on_top_whenever_they_are_invoiced(till: Till) -> None:
    agreed = till.desk.enrollment.agreed_price
    extra = till.invoice("450.00", 0, kind="EXTRA").json()
    assert (extra["kind"], extra["total_amount"]) == ("EXTRA", "531.00")
    assert till.billing().json()["due"] == str(agreed + 531)

    gst = Decimal(till.invoice(str(agreed), 0).json()["gst_amount"])
    assert till.billing().json()["due"] == str(agreed + gst + 531)
    assert till.invoice("450.00", 0).status_code == 409
    assert till.pay(str(agreed + gst + 531)).status_code == 201
    assert till.pay("0.01").status_code == 409


def test_a_price_that_includes_the_government_fee_is_not_charged_twice(
    till: Till, db: Session
) -> None:
    enrollment = till.desk.enrollment
    enrollment.agreed_price, enrollment.includes_govt_fee = Decimal("10500.00"), True
    db.commit()

    assert till.invoice("9500.01", "1000.00").status_code == 409
    invoice = till.invoice("9500.00", "1000.00").json()

    # GST is on the school's share only, and the fee is inside the 10,500.
    assert (invoice["gst_amount"], invoice["total_amount"]) == ("1710.00", "12210.00")
    assert till.billing().json()["due"] == "12210.00"


def test_payments_settle_the_oldest_invoice_first(till: Till) -> None:
    first = till.invoice("1000.00", 0).json()["id"]  # 1180 with GST.
    second = till.invoice("450.00", 0, kind="EXTRA").json()["id"]  # 531 with GST.
    till.pay("1200.00")

    def shown(invoice_id: str) -> tuple[str, str]:
        url = f"{API}/invoices/{invoice_id}"
        row = till.desk.api.get(url, headers=auth(till.desk.user)).json()
        return row["amount_paid"], row["balance_due"]

    assert shown(first) == ("1180.00", "0.00")
    assert shown(second) == ("20.00", "511.00")


def test_a_cancelled_enrollment_owes_only_its_unpaid_invoices(
    till: Till, db: Session
) -> None:
    def due() -> str:
        return till.billing().json()["due"]

    def outstanding() -> Decimal:
        return outstanding_dues(db, datetime.now(UTC) + timedelta(minutes=1))

    others = outstanding() - 7500
    till.invoice("1000.00", 0)  # 1180 with GST.
    till.pay("200.00")
    assert due() == "7300.00"

    enrollment = db.get_one(Enrollment, till.desk.enrollment.id)
    enrollment.status = EnrollmentStatus.CANCELLED
    db.commit()
    assert (due(), outstanding() - others) == ("980.00", 980)

    assert till.pay("981.00").status_code == 409
    assert till.pay("980.00").status_code == 201
    assert (due(), outstanding() - others) == ("0.00", 0)


def test_money_kept_from_a_cancelled_course_does_not_pay_for_the_next(
    till: Till, db: Session
) -> None:
    till.pay("5000.00")
    db.get_one(Enrollment, till.desk.enrollment.id).status = EnrollmentStatus.CANCELLED
    db.commit()
    assert till.billing().json()["due"] == "0.00"

    enroll(db, till.desk.learner)
    assert till.billing().json()["due"] == "7500.00"
