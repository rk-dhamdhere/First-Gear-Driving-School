from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_staff
from app.models import OutboxEvent, User
from app.models.reliability import OutboxStatus
from app.schemas.automation import FailedEvent
from app.services import outbox

router = APIRouter(prefix="/outbox", tags=["outbox"])


@router.get(
    "/failed",
    summary="List the latest failed events",
    response_model=list[FailedEvent],
    dependencies=[Depends(require_staff)],
)
def list_failed(db: Session = Depends(get_db)) -> list[OutboxEvent]:
    return list(
        db.scalars(
            select(OutboxEvent)
            .where(OutboxEvent.status == OutboxStatus.FAILED)
            .order_by(OutboxEvent.created_at.desc())
            .limit(100)
        )
    )


@router.post("/{event_id}/retry", summary="Retry a failed event", status_code=202)
def retry(
    event_id: UUID,
    actor: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> dict[str, OutboxStatus]:
    outbox.retry_failed(db, event_id, actor)
    db.commit()
    return {"status": OutboxStatus.PENDING}
