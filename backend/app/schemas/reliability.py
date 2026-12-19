from datetime import datetime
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
