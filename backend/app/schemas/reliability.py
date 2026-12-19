from datetime import datetime
from uuid import UUID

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
