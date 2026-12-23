"""Outbox contract between FastAPI and n8n.

1. notify() writes each message and its event in the caller's transaction. Telegram and email
   are separate events, so one can fail or be retried without repeating the other.
2. dispatch_due() posts {event_id, event_type, idempotency_key} to the n8n webhook.
3. n8n calls claim(). Only the first call gets the message, so replays send nothing.
4. n8n sends the message and calls report().

A failed attempt is retried with backoff, up to MAX_ATTEMPTS. If it is unknown whether
the message went out, the event fails and a person decides: a missed message is easier
to fix than a duplicate.
"""

from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException
from app.core.logging import get_logger
from app.core.security import otp_code
from app.db.session import SessionLocal
from app.models import (
    AuditEvent,
    FollowUpLog,
    Learner,
    Lesson,
    Notification,
    NotificationPreference,
    OtpSession,
    OutboxEvent,
    Reservation,
    User,
    WaitlistOffer,
)
from app.models.reliability import (
    NotificationChannel,
    NotificationStatus,
    OutboxStatus,
)
from app.models.training import SessionStatus
from app.schemas.automation import ClaimResponse, DeliveryOutcome
from app.services.messages import MESSAGES, OPTIONAL
from app.services.policies import follow_up_stop_reason

logger = get_logger(__name__)

MESSAGE_EVENT = "notification.requested"
MAX_ATTEMPTS = 5
# Times the timeout, this stays under the 2-minute timeout of the n8n node that calls it.
BATCH_SIZE = 20
# In 24 hours, for a person who also gets their codes by email.
TELEGRAM_CODES_PER_PERSON = 3
WEBHOOK_TIMEOUT_SECONDS = 5
# How long n8n has to report back after it claims an event.
CLAIM_LEASE = timedelta(minutes=10)


def retry_delay(attempts: int) -> timedelta:
    """2, 4, 8, 16, then 32 minutes."""
    return timedelta(minutes=2**attempts)


def notify(
    db: Session,
    recipient: Learner | User,
    template: str,
    params: dict[str, str],
    key: str,
    **refs: UUID | str,
) -> Notification | None:
    """Queue an email if the recipient has an address. A login code also goes on Telegram,
    up to the daily caps.

    Returns the first message queued, or None if there is no address, this key was queued
    before or the recipient switched it off.
    """
    if preference := OPTIONAL.get(template):
        user_id = recipient.id if isinstance(recipient, User) else recipient.user_id
        chosen = db.get(NotificationPreference, user_id) if user_id else None
        if chosen and not getattr(chosen, preference):
            return None
    telegram = email = None
    if template == "login_code" and _telegram_allowed(db, recipient):
        telegram = _queue(
            db,
            recipient,
            NotificationChannel.TELEGRAM,
            recipient.phone,
            template,
            params,
            key,
            refs,
        )
    if recipient.email:
        email = _queue(
            db,
            recipient,
            NotificationChannel.EMAIL,
            recipient.email,
            template,
            params,
            f"{key}:email",
            refs,
        )
    return telegram or email


def _telegram_allowed(db: Session, recipient: Learner | User) -> bool:
    """Codes cost money, so someone asking for them again and again must not run up a bill."""
    # shortcut: simultaneous requests can pass the cap by a few, lock here if that ever matters
    total, own = db.execute(
        select(
            func.count(),
            func.count().filter(Notification.destination == recipient.phone),
        ).where(
            Notification.channel == NotificationChannel.TELEGRAM,
            Notification.created_at > func.now() - timedelta(days=1),
        )
    ).one()
    if total >= settings.telegram_codes_per_day:
        logger.warning("Daily Telegram cap reached: login codes go by email only.")
        return False
    return own < TELEGRAM_CODES_PER_PERSON or recipient.email is None


def _queue(
    db: Session,
    recipient: Learner | User,
    channel: NotificationChannel,
    destination: str,
    template: str,
    params: dict[str, str],
    key: str,
    refs: dict[str, UUID | str],
) -> Notification | None:
    event_id = db.scalar(
        insert(OutboxEvent)
        .values(
            event_type=MESSAGE_EVENT,
            payload={
                "template": template,
                "params": params,
                **{name: str(value) for name, value in refs.items()},
            },
            idempotency_key=key,
            next_retry_at=datetime.now(UTC),
        )
        .on_conflict_do_nothing(index_elements=["idempotency_key"])
        .returning(OutboxEvent.id)
    )
    if event_id is None:
        return None
    notification = Notification(
        user_id=recipient.id if isinstance(recipient, User) else None,
        learner_id=recipient.id if isinstance(recipient, Learner) else None,
        outbox_event_id=event_id,
        channel=channel,
        destination=destination,
        body=MESSAGES[template].format(**params),
        idempotency_key=key,
    )
    db.add(notification)
    db.flush()
    return notification


def _notification(db: Session, event: OutboxEvent) -> Notification:
    return db.scalars(
        select(Notification).where(
            Notification.idempotency_key == event.idempotency_key
        )
    ).one()


def _locked_event(db: Session, event_id: UUID) -> OutboxEvent:
    db.flush()  # The fresh read below would drop unsaved changes.
    event = db.get(OutboxEvent, event_id, with_for_update=True, populate_existing=True)
    if event is None:
        raise AppException(404, "Event not found.")
    return event


def _fail(db: Session, event: OutboxEvent, error: str) -> None:
    notification = _notification(db, event)
    event.status = OutboxStatus.FAILED
    event.last_error = notification.last_error = error
    notification.status = NotificationStatus.FAILED
    logger.error("Outbox event %s failed: %s", event.id, error)


def dispatch_due(db: Session, now: datetime | None = None) -> int:
    """Send due events to n8n. Returns how many n8n accepted."""
    now = now or datetime.now(UTC)
    due = db.scalars(
        select(OutboxEvent)
        .where(
            # Any other kind has no message: n8n cannot send it.
            OutboxEvent.event_type == MESSAGE_EVENT,
            OutboxEvent.status == OutboxStatus.PENDING,
            OutboxEvent.next_retry_at <= now,
        )
        .order_by(OutboxEvent.next_retry_at)
        .limit(BATCH_SIZE)
        .with_for_update(skip_locked=True)
    ).all()

    to_send: list[tuple[UUID, dict[str, str]]] = []
    for event in due:
        if event.claimed_at is not None:
            _fail(
                db,
                event,
                "n8n took this message but never reported back."
                " Check whether it arrived before retrying.",
            )
        elif event.retry_count >= MAX_ATTEMPTS:
            _fail(db, event, event.last_error or "n8n accepted it but never sent it.")
        else:
            event.retry_count += 1
            event.next_retry_at = now + retry_delay(event.retry_count)
            to_send.append(
                (
                    event.id,
                    {
                        "event_id": str(event.id),
                        "event_type": event.event_type,
                        "idempotency_key": event.idempotency_key,
                    },
                )
            )
    # Commit first: the attempt is counted even if we crash, and no lock is held over HTTP.
    db.commit()

    accepted = 0
    with httpx.Client(
        headers={"X-Webhook-Secret": settings.n8n_webhook_secret},
        timeout=WEBHOOK_TIMEOUT_SECONDS,
    ) as client:
        for event_id, body in to_send:
            try:
                client.post(settings.n8n_webhook_url, json=body).raise_for_status()
                accepted += 1
            except httpx.HTTPError as exc:
                logger.warning("Webhook for outbox event %s failed: %s", event_id, exc)
                event = _locked_event(db, event_id)
                # n8n may have taken the event even though the call looked failed.
                if event.status == OutboxStatus.PENDING and event.claimed_at is None:
                    event.last_error = f"Webhook: {exc}"
                db.commit()
    return accepted


def dispatch_now() -> None:
    """For a background task: a login code should not wait for the next minute."""
    with SessionLocal() as db:
        dispatch_due(db)


def _reason_not_to_send(
    db: Session, payload: dict[str, Any], now: datetime
) -> str | None:
    """Things can change between queueing and sending, so check again."""
    if follow_up_id := payload.get("follow_up_id"):
        log = db.get_one(FollowUpLog, UUID(follow_up_id))
        learner = db.get_one(Learner, log.learner_id, populate_existing=True)
        if reason := follow_up_stop_reason(learner):
            log.stop_reason = reason
            log.stopped_at = now
            return f"Not sent: follow-ups stopped ({reason})."
    if otp_session_id := payload.get("otp_session_id"):
        otp = db.get_one(OtpSession, UUID(otp_session_id), populate_existing=True)
        if otp.consumed_at is not None or otp.expires_at <= now:
            return "Not sent: the login code was used or has expired."
    if offer_id := payload.get("waitlist_offer_id"):
        if db.get_one(WaitlistOffer, UUID(offer_id)).expires_at <= now:
            return "Not sent: the waitlist offer has expired."
    if lesson_id := payload.get("lesson_id"):
        still_on = db.scalar(
            select(Lesson.id)
            .join(Reservation, Reservation.id == Lesson.reservation_id)
            .where(
                Lesson.id == UUID(lesson_id),
                Lesson.status == SessionStatus.BOOKED,
                Reservation.is_active,
                Reservation.start_at == datetime.fromisoformat(payload["start_at"]),
                Reservation.start_at > now,
            )
        )
        if still_on is None:
            return "Not sent: the lesson was cancelled, moved or has started."
    return None


def claim(db: Session, event_id: UUID, now: datetime | None = None) -> ClaimResponse:
    now = now or datetime.now(UTC)
    event = _locked_event(db, event_id)
    if event.status != OutboxStatus.PENDING or event.claimed_at is not None:
        return ClaimResponse(send=False)
    notification = _notification(db, event)
    reason = _reason_not_to_send(db, event.payload, now)
    if notification.channel == NotificationChannel.WHATSAPP:
        reason = "Not sent: WhatsApp is switched off."
    if reason:
        _fail(db, event, reason)
        return ClaimResponse(send=False)

    event.claimed_at = now
    event.next_retry_at = now + CLAIM_LEASE
    template = event.payload["template"]
    params = event.payload["params"]
    if otp_session_id := event.payload.get("otp_session_id"):
        # Worked out only now, so a usable code is never stored.
        params = {"code": otp_code(UUID(otp_session_id))}
    return ClaimResponse(
        send=True,
        channel=notification.channel,
        destination=notification.destination,
        # Telegram only takes the code; email sends the text.
        template=template,
        params=params,
        body=MESSAGES[template].format(**params),
    )


def report(
    db: Session,
    event_id: UUID,
    outcome: DeliveryOutcome,
    error: str | None = None,
    now: datetime | None = None,
) -> OutboxStatus:
    now = now or datetime.now(UTC)
    event = _locked_event(db, event_id)
    # A repeated report. FAILED can still become DELIVERED if n8n reports late.
    if event.claimed_at is None or event.status == OutboxStatus.DELIVERED:
        return event.status

    if outcome == DeliveryOutcome.SENT:
        notification = _notification(db, event)
        event.status = OutboxStatus.DELIVERED
        notification.status = NotificationStatus.SENT
        notification.sent_at = now
        event.last_error = notification.last_error = None
    elif event.status == OutboxStatus.PENDING:
        error = error or "n8n gave no reason."
        if outcome == DeliveryOutcome.UNKNOWN:
            _fail(db, event, f"It may or may not have been sent: {error}")
        elif event.retry_count >= MAX_ATTEMPTS:
            _fail(db, event, error)
        else:
            event.claimed_at = None
            event.last_error = error
            event.next_retry_at = now + retry_delay(event.retry_count)
            logger.warning("Outbox event %s will be retried: %s", event.id, error)
    db.flush()
    return event.status


def retry_failed(db: Session, event_id: UUID, actor: User) -> None:
    event = _locked_event(db, event_id)
    if event.status != OutboxStatus.FAILED:
        raise AppException(409, "Only a failed event can be retried.")
    notification = _notification(db, event)
    db.add(
        AuditEvent(
            actor_user_id=actor.id,
            action="outbox.retried",
            entity_type="outbox_event",
            entity_id=event.id,
            details={"last_error": event.last_error},
        )
    )
    event.status = OutboxStatus.PENDING
    event.retry_count = 0
    event.next_retry_at = datetime.now(UTC)
    event.claimed_at = None
    event.last_error = None
    notification.status = NotificationStatus.PENDING
    notification.last_error = None
