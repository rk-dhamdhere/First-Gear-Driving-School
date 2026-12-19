"""For n8n only, authenticated with the service key."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy import func, select
from secrets import compare_digest
from app.core.exceptions import AppException
from app.models import OutboxEvent
from app.dependencies.auth import require_staff
from app.models import AuditEvent, User
from app.core.config import settings
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_service_key
from app.models.reliability import OutboxStatus
from app.schemas.automation import ClaimResponse, DeliveryReport, OptOut
from app.services import automation, outbox

router = APIRouter(
    prefix="/automation",
    tags=["automation (n8n)"],
    dependencies=[Depends(require_service_key)],
)


@router.post("/jobs/{job}", summary="Queue the messages that are due")
def run_job(job: automation.Job, db: Session = Depends(get_db)) -> dict[str, int]:
    queued = automation.JOBS[job](db, datetime.now(UTC))
    db.commit()
    return {"queued": queued}


@router.post("/outbox/dispatch", summary="Send due events to the n8n webhook")
def dispatch(db: Session = Depends(get_db)) -> dict[str, int]:
    return {"accepted": outbox.dispatch_due(db)}


@router.post("/outbox/{event_id}/claim", summary="Get a message to send, once")
def claim(event_id: UUID, db: Session = Depends(get_db)) -> ClaimResponse:
    response = outbox.claim(db, event_id)
    db.commit()
    return response


@router.post("/outbox/{event_id}/result", summary="Report what happened to a message")
def report(
    event_id: UUID, body: DeliveryReport, db: Session = Depends(get_db)
) -> dict[str, OutboxStatus]:
    status = outbox.report(db, event_id, body.outcome, body.error)
    db.commit()
    return {"status": status}


@router.post("/opt-outs", summary="Stop enquiry follow-ups to a phone number")
def opt_out(body: OptOut, db: Session = Depends(get_db)) -> dict[str, int]:
    learners = automation.opt_out(db, body.phone)
    db.commit()
    return {"learners": learners}


@router.get("/workflows", summary="List configured workflow jobs")
def workflows(_: User = Depends(require_staff)) -> list[dict[str, str]]:
    return [
        {"name": job.value, "status": "CONFIGURED"}
        for job in automation.Job
    ]


@router.get("/executions", summary="List recent outbox executions")
def executions(
    limit: int = 50,
    offset: int = 0,
    _: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> list[dict[str, object]]:
    events = db.scalars(
        select(OutboxEvent)
        .order_by(OutboxEvent.created_at.desc())
        .limit(min(max(limit, 1), 200))
        .offset(max(offset, 0))
    ).all()
    return [
        {
            "execution_id": event.id,
            "event_type": event.event_type,
            "status": event.status,
            "retry_count": event.retry_count,
            "last_error": event.last_error,
            "created_at": event.created_at,
        }
        for event in events
    ]


@router.get("/executions/{execution_id}", summary="Get an outbox execution")
def execution(
    execution_id: UUID,
    _: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    event = db.get(OutboxEvent, execution_id)
    if event is None:
        raise AppException(404, "Workflow execution not found.")
    return {
        "execution_id": event.id,
        "event_type": event.event_type,
        "status": event.status,
        "retry_count": event.retry_count,
        "last_error": event.last_error,
        "created_at": event.created_at,
    }


@router.get("/health", summary="Workflow and outbox health")
def workflow_health(
    _: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> dict[str, int | str]:
    pending = db.scalar(
        select(func.count()).select_from(OutboxEvent).where(
            OutboxEvent.status == OutboxStatus.PENDING
        )
    ) or 0
    failed = db.scalar(
        select(func.count()).select_from(OutboxEvent).where(
            OutboxEvent.status == OutboxStatus.FAILED
        )
    ) or 0
    return {"status": "degraded" if failed else "healthy", "pending": pending, "failed": failed}


@router.post("/webhooks/n8n/callback", summary="Receive authenticated n8n callbacks")
def n8n_callback(
    request: Request,
    x_webhook_secret: str | None = Header(default=None),
) -> dict[str, str]:
    if x_webhook_secret is None or not compare_digest(
        x_webhook_secret.encode(), settings.n8n_webhook_secret.encode()
    ):
        raise AppException(401, "Invalid webhook secret.")
    return {"status": "accepted"}
