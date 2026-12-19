from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import STAFF, get_current_user, learner_access
from app.models import (
    Enrollment,
    Invoice,
    Learner,
    Payment,
    PaymentAdjustment,
    User,
)
from app.models.finance import InvoiceKind
from app.models.identity import UserRole
from app.schemas.billing import (
    AdjustmentCreate,
    AdjustmentOut,
    BillingOut,
    InvoiceCreate,
    InvoiceOut,
    PaymentCreate,
    PaymentOut,
)
from app.services.automation import SCHOOL_TIMEZONE
from app.services.events import record, tell
from app.services.finance import current_enrollment_balance

router = APIRouter(prefix="/learners/{learner_id}", tags=["billing"])

PAISA = Decimal("0.01")


def _check_enrollment(db: Session, learner: Learner, enrollment_id: UUID) -> None:
    # Any status: money can still be owed after the course ends.
    enrollment = db.get(Enrollment, enrollment_id)
    if enrollment is None or enrollment.learner_id != learner.id:
        raise AppException(404, "Enrollment not found.")


def _check_replay(row: Any, **sent: Any) -> None:
    if any(getattr(row, field) != value for field, value in sent.items()):
        raise AppException(409, "This idempotency key was used for something else.")


def _check_course_price(db: Session, body: InvoiceCreate) -> None:
    enrollment = db.get(Enrollment, body.enrollment_id)
    school, government = db.execute(
        select(
            func.coalesce(func.sum(Invoice.school_fee_amount), 0),
            func.coalesce(func.sum(Invoice.govt_licence_fee_amount), 0),
        ).where(
            Invoice.enrollment_id == enrollment.id, Invoice.kind == InvoiceKind.COURSE
        )
    ).one()
    left = enrollment.agreed_price - school
    billed = body.school_fee_amount
    if enrollment.includes_govt_fee:
        left -= government
        billed += body.govt_licence_fee_amount
    if billed and billed > left:
        raise AppException(
            409,
            f"Only {max(left, 0)} of the agreed price is left to invoice. "
            "Bill extra lessons as EXTRA.",
        )


def _invoice_number(db: Session, today: date) -> str:
    """Numbers run without gaps in each financial year (April to March)."""
    # Held until commit, so two invoices cannot take the same number.
    db.execute(select(func.pg_advisory_xact_lock(func.hashtext("invoice-number"))))
    year = today.year - (today.month < 4)
    prefix = f"FG/{year}-{(year + 1) % 100:02}/"
    issued = db.scalar(
        select(func.count()).where(Invoice.invoice_number.startswith(prefix))
    )
    return f"{prefix}{issued + 1:04}"


def _invoice_out(invoice: Invoice) -> InvoiceOut:
    total = (
        invoice.school_fee_amount
        + invoice.gst_amount
        + invoice.govt_licence_fee_amount
    )
    return InvoiceOut.model_validate({**vars(invoice), "total_amount": total})


@router.post("/invoices", status_code=201, summary="Issue a GST invoice")
def create_invoice(
    body: InvoiceCreate,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InvoiceOut:
    db.refresh(learner, with_for_update=True)
    _check_enrollment(db, learner, body.enrollment_id)
    sent = body.model_dump(exclude={"idempotency_key"})
    # The key doubles as the invoice's ID.
    if invoice := db.get(Invoice, body.idempotency_key):
        _check_replay(invoice, **sent)
        return _invoice_out(invoice)
    if body.kind == InvoiceKind.COURSE:
        _check_course_price(db, body)
    gst = body.school_fee_amount * settings.gst_rate_percent / 100
    invoice = Invoice(
        id=body.idempotency_key,
        **sent,
        gst_amount=gst.quantize(PAISA, ROUND_HALF_UP),
        invoice_number=_invoice_number(db, datetime.now(SCHOOL_TIMEZONE).date()),
    )
    db.add(invoice)
    db.flush()
    record(
        db,
        user,
        "invoice.issued",
        invoice,
        {
            "invoice_number": invoice.invoice_number,
            "gst_rate_percent": str(settings.gst_rate_percent),
        },
    )
    db.commit()
    db.refresh(invoice)
    return _invoice_out(invoice)


@router.post("/payments", status_code=201, summary="Record a payment at the desk")
def create_payment(
    body: PaymentCreate,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaymentOut:
    db.refresh(learner, with_for_update=True)
    _check_enrollment(db, learner, body.enrollment_id)
    sent = body.model_dump(exclude={"idempotency_key"})
    key = f"desk:{body.idempotency_key}"
    if payment := db.scalar(select(Payment).where(Payment.idempotency_key == key)):
        _check_replay(payment, **sent)
        return _with_adjustments(db, [payment])[0]
    enrollment = db.get(Enrollment, body.enrollment_id)
    if enrollment is None:
        raise AppException(404, "Enrollment not found.")
    balance = current_enrollment_balance(db, enrollment)
    if body.amount > balance:
        raise AppException(409, f"Payment exceeds the outstanding balance of {balance}.")
    payment = Payment(**sent, idempotency_key=key, received_by_user_id=user.id)
    db.add(payment)
    db.flush()
    audit_id = record(
        db,
        user,
        "payment.received",
        payment,
        {"amount": str(payment.amount), "method": payment.method},
    )
    tell(db, audit_id, learner, "payment_received", amount=f"{payment.amount:,.2f}")
    db.commit()
    return payment


@router.post(
    "/payments/{payment_id}/adjustments",
    status_code=201,
    summary="Refund or reverse a payment, or undo a refund",
)
def adjust_payment(
    payment_id: UUID,
    body: AdjustmentCreate,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaymentOut:
    # Locked, so two refunds cannot both pass the limit below.
    payment = db.scalar(
        select(Payment)
        .join(Enrollment, Enrollment.id == Payment.enrollment_id)
        .where(Payment.id == payment_id, Enrollment.learner_id == learner.id)
        .with_for_update(of=Payment)
    )
    if payment is None:
        raise AppException(404, "Payment not found.")
    db.scalar(
        select(Learner)
        .join(Enrollment, Enrollment.learner_id == Learner.id)
        .where(Enrollment.id == payment.enrollment_id)
        .with_for_update(of=Learner)
    )
    key = f"desk:{body.idempotency_key}"
    sent = {
        "adjusts_payment_id": payment.id,
        "amount": body.amount,
        "reason": body.reason,
    }
    if adjustment := db.scalar(
        select(PaymentAdjustment).where(PaymentAdjustment.idempotency_key == key)
    ):
        _check_replay(adjustment, **sent)
        return _with_adjustments(db, [payment])[0]
    adjusted = db.scalar(
        select(func.coalesce(func.sum(PaymentAdjustment.amount), 0)).where(
            PaymentAdjustment.adjusts_payment_id == payment.id
        )
    )
    kept = payment.amount + adjusted
    if not body.amount or not 0 <= kept + body.amount <= payment.amount:
        raise AppException(
            409, f"{kept} of this payment of {payment.amount} can be refunded."
        )
    adjustment = PaymentAdjustment(
        **sent, idempotency_key=key, created_by_user_id=user.id
    )
    db.add(adjustment)
    db.flush()
    audit_id = record(
        db,
        user,
        "payment.adjusted",
        adjustment,
        {"payment_id": str(payment.id), "amount": str(body.amount)},
    )
    if body.amount < 0:
        tell(db, audit_id, learner, "payment_refunded", amount=f"{-body.amount:,.2f}")
    db.commit()
    return _with_adjustments(db, [payment])[0]


def _with_adjustments(db: Session, payments: list[Payment]) -> list[PaymentOut]:
    out = {payment.id: PaymentOut.model_validate(payment) for payment in payments}
    for adjustment in db.scalars(
        select(PaymentAdjustment)
        .where(PaymentAdjustment.adjusts_payment_id.in_(out))
        .order_by(PaymentAdjustment.created_at)
    ):
        out[adjustment.adjusts_payment_id].adjustments.append(
            AdjustmentOut.model_validate(adjustment)
        )
    return list(out.values())


@router.get("/billing", summary="Invoices, payments and what is still due")
def get_billing(
    learner: Learner = Depends(
        learner_access(*STAFF, UserRole.LEARNER, UserRole.PARENT)
    ),
    db: Session = Depends(get_db),
) -> BillingOut:
    enrollment_rows = db.scalars(
        select(Enrollment).where(Enrollment.learner_id == learner.id)
    ).all()
    enrollment_ids = [enrollment.id for enrollment in enrollment_rows]
    invoices = [
        _invoice_out(invoice)
        for invoice in db.scalars(
            select(Invoice)
            .where(Invoice.enrollment_id.in_(enrollment_ids))
            .order_by(Invoice.issued_at)
        )
    ]
    payments = _with_adjustments(
        db,
        db.scalars(
            select(Payment)
            .where(Payment.enrollment_id.in_(enrollment_ids))
            .order_by(Payment.paid_at)
        ).all(),
    )
    invoiced = sum((i.total_amount for i in invoices), Decimal("0.00"))
    received = sum(
        (
            payment.amount + sum(adjustment.amount for adjustment in payment.adjustments)
            for payment in payments
        ),
        Decimal("0.00"),
    )
    due = sum(
        (current_enrollment_balance(db, enrollment) for enrollment in enrollment_rows),
        Decimal("0.00"),
    )
    return BillingOut(
        invoices=invoices,
        payments=payments,
        invoiced=invoiced,
        received=received,
        due=due,
    )
