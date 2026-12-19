from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Enum,
    ForeignKey,
    Index,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAt, UpdatedAt, UuidPk


class OutboxStatus(StrEnum):
    PENDING = "PENDING"
    DELIVERED = "DELIVERED"
    FAILED = "FAILED"


class NotificationChannel(StrEnum):
    WHATSAPP = "WHATSAPP"
    EMAIL = "EMAIL"


class NotificationStatus(StrEnum):
    PENDING = "PENDING"
    SENT = "SENT"
    DELIVERED = "DELIVERED"
    FAILED = "FAILED"


class AuditEvent(Base):
    """Append-only: a trigger created in the migration rejects changes."""

    __tablename__ = "audit_events"
    __table_args__ = (Index(None, "entity_type", "entity_id", "created_at"),)

    id: Mapped[UuidPk]
    # NULL when the system acted, not a person.
    actor_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(100))
    entity_type: Mapped[str] = mapped_column(String(100))
    entity_id: Mapped[UUID]
    details: Mapped[dict[str, Any]] = mapped_column(
        JSONB, server_default=text("'{}'::jsonb")
    )
    created_at: Mapped[CreatedAt]


class OutboxEvent(Base):
    __tablename__ = "outbox_events"
    __table_args__ = (
        CheckConstraint("retry_count >= 0", name="retry_count_non_negative"),
        # The dispatcher only ever looks for pending events that are due.
        Index(
            "ix_outbox_events_due",
            "next_retry_at",
            postgresql_where=text("status = 'PENDING'"),
        ),
    )

    id: Mapped[UuidPk]
    event_type: Mapped[str] = mapped_column(String(100))
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB)
    idempotency_key: Mapped[str] = mapped_column(String(255), unique=True)
    status: Mapped[OutboxStatus] = mapped_column(
        Enum(OutboxStatus, name="outbox_status"), server_default="PENDING"
    )
    retry_count: Mapped[int] = mapped_column(server_default=text("0"))
    next_retry_at: Mapped[datetime] = mapped_column(server_default=func.now())
    created_at: Mapped[CreatedAt]


class Notification(Base):
    """One message to one person, with its delivery status."""

    __tablename__ = "notifications"
    __table_args__ = (
        CheckConstraint("num_nonnulls(user_id, learner_id) = 1", name="one_recipient"),
        Index(None, "status", "created_at"),
    )

    id: Mapped[UuidPk]
    # A learner may have no login, so either one can be the recipient.
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"), index=True)
    learner_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("learners.id"), index=True
    )
    outbox_event_id: Mapped[UUID | None] = mapped_column(ForeignKey("outbox_events.id"))
    channel: Mapped[NotificationChannel] = mapped_column(
        Enum(NotificationChannel, name="notification_channel")
    )
    # Phone or email it was sent to. 320 is the longest email address.
    destination: Mapped[str] = mapped_column(String(320))
    body: Mapped[str] = mapped_column(Text)
    idempotency_key: Mapped[str] = mapped_column(String(255), unique=True)
    status: Mapped[NotificationStatus] = mapped_column(
        Enum(NotificationStatus, name="notification_status"), server_default="PENDING"
    )
    last_error: Mapped[str | None] = mapped_column(Text)
    sent_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]
