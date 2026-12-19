from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import get_current_user
from app.models import InternalNotification, User
from app.schemas.reliability import InternalNotificationOut

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", summary="List notifications visible to the current user")
def list_notifications(
    unread_only: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[InternalNotificationOut]:
    query = select(InternalNotification).where(
        (InternalNotification.audience_user_id == user.id)
        | (InternalNotification.audience_role == user.role)
    )
    if unread_only:
        query = query.where(InternalNotification.read_at.is_(None))
    rows = db.scalars(query.order_by(InternalNotification.created_at.desc())).all()
    return [InternalNotificationOut.model_validate(row) for row in rows]


@router.post("/{notification_id}/read", summary="Mark a notification as read")
def mark_read(
    notification_id: UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InternalNotificationOut:
    item = db.scalar(
        select(InternalNotification).where(
            InternalNotification.id == notification_id,
            (InternalNotification.audience_user_id == user.id)
            | (InternalNotification.audience_role == user.role),
        )
    )
    if item is None:
        raise AppException(404, "Notification not found.")
    if item.read_at is None:
        item.read_at = datetime.now(UTC)
    db.commit()
    return InternalNotificationOut.model_validate(item)


@router.post("/{notification_id}/acknowledge", summary="Acknowledge a notification")
def acknowledge(
    notification_id: UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InternalNotificationOut:
    item = db.scalar(
        select(InternalNotification).where(
            InternalNotification.id == notification_id,
            (InternalNotification.audience_user_id == user.id)
            | (InternalNotification.audience_role == user.role),
        )
    )
    if item is None:
        raise AppException(404, "Notification not found.")
    if item.read_at is None:
        item.read_at = datetime.now(UTC)
    if item.acknowledged_at is None:
        item.acknowledged_at = datetime.now(UTC)
    db.commit()
    return InternalNotificationOut.model_validate(item)
