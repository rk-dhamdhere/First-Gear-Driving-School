from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.schemas.common import OrmModel


class InternalNotificationOut(OrmModel):
    id: UUID
    category: str
    severity: str
    title: str
    body: str
    entity_type: str | None
    entity_id: UUID | None
    read_at: datetime | None
    acknowledged_at: datetime | None
    created_at: datetime


class Preferences(BaseModel):
    """Bookings, payments, licence dates and safety messages are always sent."""

    model_config = ConfigDict(from_attributes=True, extra="forbid")

    lesson_reminders: bool = True
    # Lesson summaries and simulator scores.
    progress_updates: bool = True


class AuditEventOut(OrmModel):
    id: UUID
    # None: the system acted, not a person.
    actor_name: str | None
    action: str
    entity_type: str
    entity_id: UUID
    details: dict[str, Any]
    created_at: datetime


class AuditEventPage(BaseModel):
    items: list[AuditEventOut]
    total: int
