from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_roles
from app.models import AuditEvent, User
from app.models.identity import UserRole
from app.schemas.reliability import AuditEventOut, AuditEventPage

router = APIRouter(prefix="/audit-events", tags=["audit"])


@router.get(
    "",
    summary="Owner: the audit trail, newest first",
    dependencies=[Depends(require_roles(UserRole.OWNER))],
)
def list_audit_events(
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> AuditEventPage:
    rows = db.execute(
        select(
            AuditEvent.id,
            User.full_name.label("actor_name"),
            AuditEvent.action,
            AuditEvent.entity_type,
            AuditEvent.entity_id,
            AuditEvent.details,
            AuditEvent.created_at,
        )
        .outerjoin(User, User.id == AuditEvent.actor_user_id)
        .order_by(AuditEvent.created_at.desc(), AuditEvent.id)
        .offset(offset)
        .limit(limit)
    ).all()
    return AuditEventPage(
        items=[AuditEventOut.model_validate(row) for row in rows],
        total=db.scalar(select(func.count()).select_from(AuditEvent)) or 0,
    )
