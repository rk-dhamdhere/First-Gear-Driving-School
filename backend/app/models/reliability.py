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
    UniqueConstraint,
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
    # Switched off: only old rows have it.
    WHATSAPP = "WHATSAPP"
    TELEGRAM = "TELEGRAM"
    EMAIL = "EMAIL"


class NotificationStatus(StrEnum):
    PENDING = "PENDING"
    SENT = "SENT"
    DELIVERED = "DELIVERED"
    FAILED = "FAILED"


class FollowUpStep(StrEnum):
    DAY_1 = "DAY_1"
    WEEK_1 = "WEEK_1"
    WEEK_2 = "WEEK_2"


class FollowUpStopReason(StrEnum):
    CONVERTED = "CONVERTED"
    OPTED_OUT = "OPTED_OUT"
    CLOSED = "CLOSED"
    # A later step was already due, for example after an outage.
    SUPERSEDED = "SUPERSEDED"


class NotificationSeverity(StrEnum):
    INFO = "INFO"
    WARNING = "WARNING"
    CRITICAL = "CRITICAL"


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
    # Set while n8n is sending. Only one claim wins, so a replay cannot send twice.
    claimed_at: Mapped[datetime | None]
    last_error: Mapped[str | None] = mapped_column(Text)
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


class NotificationPreference(Base):
    """Only optional messages can be muted. No row means everything is on."""

    __tablename__ = "notification_preferences"

    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    lesson_reminders: Mapped[bool] = mapped_column(server_default=text("true"))
    progress_updates: Mapped[bool] = mapped_column(server_default=text("true"))
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class InternalNotification(Base):
    """Role-visible in-app notification centre item."""

    __tablename__ = "internal_notifications"
    __table_args__ = (
        CheckConstraint(
            "acknowledged_at IS NULL OR read_at IS NOT NULL",
            name="notification_ack_requires_read",
        ),
        Index("ix_internal_notifications_role_unread", "audience_role", "read_at"),
    )

    id: Mapped[UuidPk]
    audience_role: Mapped[str | None] = mapped_column(String(20))
    audience_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    learner_id: Mapped[UUID | None] = mapped_column(ForeignKey("learners.id"))
    category: Mapped[str] = mapped_column(String(50))
    severity: Mapped[NotificationSeverity] = mapped_column(
        Enum(NotificationSeverity, name="notification_severity"),
        server_default="INFO",
    )
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    entity_type: Mapped[str | None] = mapped_column(String(100))
    entity_id: Mapped[UUID | None]
    read_at: Mapped[datetime | None]
    acknowledged_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]


class FollowUpLog(Base):
    """One enquiry follow-up step. Delivery status is on the linked notification."""

    __tablename__ = "follow_up_logs"
    __table_args__ = (
        UniqueConstraint("learner_id", "step"),
        CheckConstraint(
            "(stop_reason IS NULL) = (stopped_at IS NULL)", name="stop_recorded"
        ),
        Index(
            "ix_follow_up_logs_open",
            "due_at",
            postgresql_where=text("notification_id IS NULL AND stop_reason IS NULL"),
        ),
    )

    id: Mapped[UuidPk]
    learner_id: Mapped[UUID] = mapped_column(ForeignKey("learners.id"))
    step: Mapped[FollowUpStep] = mapped_column(
        Enum(FollowUpStep, name="follow_up_step")
    )
    due_at: Mapped[datetime]
    # NULL until the step is queued for sending.
    notification_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("notifications.id"), unique=True
    )
    stop_reason: Mapped[FollowUpStopReason | None] = mapped_column(
        Enum(FollowUpStopReason, name="follow_up_stop_reason")
    )
    stopped_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]
