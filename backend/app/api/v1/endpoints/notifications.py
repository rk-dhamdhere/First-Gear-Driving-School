from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import get_current_user
from app.models import InternalNotification, NotificationPreference, User
from app.models.reliability import NotificationSeverity
from app.schemas.reliability import InternalNotificationOut, Preferences
from app.services.events import record
from app.services.messages import MESSAGES

router = APIRouter(prefix="/notifications", tags=["notifications"])


def inbox_state(db: Session, user: User) -> tuple[datetime | None, int]:
    """Changes when the user gets a notification, or reads one."""
    newest, unread = db.execute(
        select(
            func.max(InternalNotification.created_at),
            func.count().filter(InternalNotification.read_at.is_(None)),
        ).where(
            (InternalNotification.audience_user_id == user.id)
            | (InternalNotification.audience_role == user.role)
        )
    ).one()
    return newest, unread


@router.get("/unread-count", summary="Count unread notifications")
def unread_count(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    count = db.scalar(
        select(func.count(InternalNotification.id)).where(
            ((InternalNotification.audience_user_id == user.id)
             | (InternalNotification.audience_role == user.role)),
            InternalNotification.read_at.is_(None),
        )
    ) or 0
    return {"unread_count": count}


@router.get("/preferences", summary="Which optional messages the user gets")
def get_preferences(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Preferences:
    row = db.get(NotificationPreference, user.id)
    return Preferences.model_validate(row) if row else Preferences()


@router.put("/preferences", summary="Change which optional messages the user gets")
def update_preferences(
    body: Preferences,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Preferences:
    # One statement, so two requests at once cannot both insert.
    values = body.model_dump()
    db.execute(
        insert(NotificationPreference)
        .values(user_id=user.id, **values)
        .on_conflict_do_update(
            index_elements=["user_id"], set_={**values, "updated_at": func.now()}
        )
    )
    record(db, user, "notification_preferences.updated", user, values)
    db.commit()
    return body


@router.get("/templates", summary="List safe notification template names")
def list_templates(_: User = Depends(get_current_user)) -> list[str]:
    return sorted(MESSAGES)


@router.get("", summary="List notifications visible to the current user")
def list_notifications(
    unread_only: bool = False,
    category: str | None = Query(default=None, max_length=50),
    severity: NotificationSeverity | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[InternalNotificationOut]:
    query = select(InternalNotification).where(
        (InternalNotification.audience_user_id == user.id)
        | (InternalNotification.audience_role == user.role)
    )
    if unread_only:
        query = query.where(InternalNotification.read_at.is_(None))
    if category:
        query = query.where(InternalNotification.category == category)
    if severity:
        query = query.where(InternalNotification.severity == severity)
    rows = db.scalars(
        query.order_by(InternalNotification.created_at.desc()).limit(limit).offset(offset)
    ).all()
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


@router.patch("/read-all", summary="Mark all visible notifications as read")
def mark_all_read(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    now = datetime.now(UTC)
    rows = db.scalars(
        select(InternalNotification).where(
            ((InternalNotification.audience_user_id == user.id)
             | (InternalNotification.audience_role == user.role)),
            InternalNotification.read_at.is_(None),
        )
    ).all()
    for item in rows:
        item.read_at = now
    db.commit()
    return {"updated": len(rows)}


@router.get("/{notification_id}", summary="Get an authorized notification")
def get_notification(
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
