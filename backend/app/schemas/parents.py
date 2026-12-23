from datetime import datetime
from uuid import UUID

from pydantic import BaseModel

from app.schemas.common import Email, Name, OrmModel, Phone


class ParentCreate(BaseModel):
    full_name: Name
    phone: Phone
    email: Email | None = None


class ParentLinkOut(OrmModel):
    id: UUID
    parent_user_id: UUID
    learner_id: UUID
    consent_granted_by_learner: bool
    consent_timestamp: datetime | None
    revoked_at: datetime | None
