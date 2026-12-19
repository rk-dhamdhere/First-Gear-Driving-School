"""Sandbox UPI links: turns a signed gateway webhook into exactly one payment.

Links must be UPI-only at the provider, because every payment is recorded as UPI.
"""

import base64
import hashlib
import hmac
import json
from collections.abc import Mapping
from decimal import Decimal, InvalidOperation
from typing import Any, NamedTuple
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException
from app.core.logging import get_logger
from app.models import (
    AuditEvent,
    Enrollment,
    InternalNotification,
    Learner,
    Payment,
    PaymentLink,
    User,
)
from app.models.finance import PaymentMethod, PaymentProvider
from app.models.identity import UserRole
from app.models.reliability import NotificationSeverity
from app.schemas.differentiators import WebhookResult
from app.services.finance import current_enrollment_balance

logger = get_logger(__name__)


class Received(NamedTuple):
    link_id: str
    txn_id: str
    amount: Decimal
    currency: str


def create_link(
    db: Session,
    user: User,
    enrollment_id: UUID,
    provider: PaymentProvider,
    amount: Decimal,
) -> PaymentLink:
    enrollment = db.get(Enrollment, enrollment_id)
    if enrollment is None:
        raise AppException(404, "Enrollment not found.")
    db.scalar(
        select(Learner)
        .where(Learner.id == enrollment.learner_id)
        .with_for_update()
    )
    balance = current_enrollment_balance(db, enrollment)
    if amount > balance:
        raise AppException(409, f"Payment link exceeds the outstanding balance of {balance}.")
    link = PaymentLink(
        enrollment_id=enrollment_id,
        provider=provider,
        amount=amount,
        created_by_user_id=user.id,
    )
    db.add(link)
    db.flush()
    return link


def _check_signature(
    provider: PaymentProvider, headers: Mapping[str, str], body: bytes
) -> None:
    if provider == PaymentProvider.RAZORPAY:
        secret, signed = settings.razorpay_test_webhook_secret, body
    else:
        secret = settings.cashfree_test_client_secret
        signed = headers.get("x-webhook-timestamp", "").encode() + body
    # Test money must never reach a live ledger.
    if not secret or settings.environment == "production":
        raise AppException(503, "This payment webhook is switched off.")
    digest = hmac.new(secret.encode(), signed, hashlib.sha256)
    if provider == PaymentProvider.RAZORPAY:
        header, expected = "x-razorpay-signature", digest.hexdigest()
    else:
        header = "x-webhook-signature"
        expected = base64.b64encode(digest.digest()).decode()
    if not hmac.compare_digest(headers.get(header, "").encode(), expected.encode()):
        raise AppException(401, "Invalid signature.")


def _razorpay(event: dict[str, Any]) -> Received | None:
    if event["event"] != "payment_link.paid":
        return None
    payment = event["payload"]["payment"]["entity"]
    return Received(
        link_id=str(event["payload"]["payment_link"]["entity"]["reference_id"]),
        txn_id=str(payment["id"]),
        # Razorpay counts in paise.
        amount=Decimal(payment["amount"]) / 100,
        currency=payment["currency"],
    )


def _cashfree(event: dict[str, Any]) -> Received | None:
    if event["type"] != "PAYMENT_LINK_EVENT":
        return None
    order = event["data"]["order"]
    # No order when the link expired or was cancelled.
    if not order or order["transaction_status"] != "SUCCESS":
        return None
    return Received(
        link_id=str(event["data"]["link_id"]),
        txn_id=str(order["transaction_id"]),
        amount=Decimal(str(order["order_amount"])),
        currency=event["data"]["link_currency"],
    )


PARSERS = {PaymentProvider.RAZORPAY: _razorpay, PaymentProvider.CASHFREE: _cashfree}


def _find_link(
    db: Session, provider: PaymentProvider, link_id: str
) -> PaymentLink | None:
    try:
        link = db.get(PaymentLink, UUID(link_id))
    except ValueError:
        return None
    return link if link and link.provider == provider else None


def reconcile(
    db: Session, provider: PaymentProvider, headers: Mapping[str, str], body: bytes
) -> WebhookResult:
    _check_signature(provider, headers, body)
    try:
        received = PARSERS[provider](json.loads(body))
        if received:
            if not (received.amount.is_finite() and received.amount > 0):
                raise ValueError("amount")
            if (
                received.amount != received.amount.quantize(Decimal("0.01"))
                or received.amount > Decimal("99999999.99")
            ):
                raise ValueError("amount precision")
    except (ValueError, KeyError, TypeError, InvalidOperation) as exc:
        raise AppException(400, "Unexpected webhook content.") from exc
    if received is None:
        return WebhookResult.IGNORED

    link = _find_link(db, provider, received.link_id)
    if link is None or received.currency != "INR":
        # Answered with 200, as a retry would not help, but a person should look.
        logger.error("%s payment %s matches no link", provider, received.txn_id)
        return WebhookResult.IGNORED

    db.execute(
        select(
            func.pg_advisory_xact_lock(
                func.hashtext(f"payment-webhook:{provider.value}:{received.txn_id}")
            )
        )
    )
    # Older overpayments have only this audit row, and staff may have settled them by hand.
    if db.scalar(
        select(AuditEvent.id).where(
            AuditEvent.action == "payment.reconciliation_exception",
            AuditEvent.details["provider_txn_id"].astext == received.txn_id,
        )
    ):
        return WebhookResult.DUPLICATE

    enrollment = db.get(Enrollment, link.enrollment_id)
    if enrollment is None:
        logger.error("%s payment %s refers to a missing enrollment", provider, received.txn_id)
        return WebhookResult.IGNORED
    learner = db.scalar(
        select(Learner)
        .where(Learner.id == enrollment.learner_id)
        .with_for_update()
    )
    if learner is None:
        logger.error("%s payment %s refers to a missing learner", provider, received.txn_id)
        return WebhookResult.IGNORED

    if db.scalar(
        select(Payment.id).where(Payment.provider_txn_id == received.txn_id)
    ):
        return WebhookResult.DUPLICATE

    balance = current_enrollment_balance(db, enrollment)
    # The unique provider_txn_id decides, so even simultaneous replays add one payment.
    # No conflict target: in a race, either of the two unique keys can be hit first.
    payment_id = db.scalar(
        insert(Payment)
        .values(
            enrollment_id=link.enrollment_id,
            amount=received.amount,
            method=PaymentMethod.UPI,
            reference=received.txn_id,
            provider_txn_id=received.txn_id,
            idempotency_key=f"{provider.lower()}:{received.txn_id}",
        )
        .on_conflict_do_nothing()
        .returning(Payment.id)
    )
    if payment_id is None:
        return WebhookResult.DUPLICATE
    excess = received.amount - max(balance, Decimal("0.00"))
    details = {
        "provider": provider,
        "sandbox": True,
        "payment_link_id": str(link.id),
        "provider_txn_id": received.txn_id,
        # The payment holds what arrived, even if it is not what we asked for.
        "requested": str(link.amount),
        "received": str(received.amount),
    }
    if excess > 0:
        details |= {
            "available_balance": str(balance),
            "excess": str(excess),
            "reason": "PAYMENT_EXCEEDS_BALANCE",
        }
        # One row per role, because the read mark is on the row.
        for role in (UserRole.OFFICER, UserRole.OWNER):
            db.add(
                InternalNotification(
                    audience_role=role,
                    learner_id=learner.id,
                    category="payment",
                    severity=NotificationSeverity.CRITICAL,
                    title="Online payment above the balance",
                    body=(
                        f"{provider} payment {received.txn_id} of Rs {received.amount:,.2f}"
                        f" is Rs {excess:,.2f} above what was due."
                        " Review it, and refund the excess with a payment adjustment."
                    ),
                    entity_type="payment",
                    entity_id=payment_id,
                )
            )
    db.add(
        AuditEvent(
            action=(
                "payment.reconciliation_exception"
                if excess > 0
                else "payment.reconciled"
            ),
            entity_type="payment",
            entity_id=payment_id,
            details=details,
        )
    )
    db.flush()
    return WebhookResult.RECORDED
