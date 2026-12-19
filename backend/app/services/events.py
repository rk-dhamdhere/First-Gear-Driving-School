from typing import Any
from uuid import UUID, uuid4

from sqlalchemy.orm import Session

from app.db.base import Base
from app.models import AuditEvent, Learner, User
from app.services.outbox import notify


def record(
    db: Session,
    actor: User | None,
    action: str,
    entity: Base,
    details: dict[str, Any] | None = None,
) -> UUID:
    """Add the audit row and return its ID. The caller commits.

    `entity` must be flushed. Audit rows can never be deleted: no phones or codes in `details`.
    """
    audit_id = uuid4()
    db.add(
        AuditEvent(
            id=audit_id,
            actor_user_id=actor.id if actor else None,
            action=action,
            entity_type=entity.__tablename__,
            entity_id=entity.id,
            details=details or {},
        )
    )
    return audit_id


def tell(
    db: Session,
    audit_id: UUID,
    recipient: Learner | User,
    template: str,
    refs: dict[str, UUID | str] | None = None,
    **params: str,
) -> None:
    """Queue a message about the change in `audit_id`, in the same transaction."""
    notify(
        db,
        recipient,
        template,
        {"name": recipient.full_name, **params},
        f"{template}:{audit_id}",
        **(refs or {}),
    )
