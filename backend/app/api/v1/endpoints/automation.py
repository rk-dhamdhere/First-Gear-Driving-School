"""`router` is for n8n, with the service key; `staff_router` is for the office."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import require_service_key, require_staff
from app.models import OutboxEvent, User
from app.models.reliability import OutboxStatus
from app.schemas.automation import ClaimResponse, DeliveryReport, OptOut
from app.services import automation, outbox, waitlist

router = APIRouter(
    prefix="/automation",
    tags=["automation (n8n)"],
    dependencies=[Depends(require_service_key)],
)
staff_router = APIRouter(prefix="/automation", tags=["automation"])


# Before /jobs/{job}, which would refuse this name.
@router.post("/jobs/waitlist-offers", summary="Offer freed lesson slots to the waitlist")
def offer_freed_slots(db: Session = Depends(get_db)) -> dict[str, int]:
    queued = waitlist.offer_freed_slots(db, datetime.now(UTC))
    db.commit()
    return {"queued": queued}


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


@staff_router.get("/workflows", summary="List configured workflow jobs")
def workflows(_: User = Depends(require_staff)) -> list[dict[str, str]]:
    return [
        {"name": job.value, "status": "CONFIGURED"}
        for job in automation.Job
    ]


@staff_router.get("/executions", summary="List recent outbox executions")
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


@staff_router.get("/executions/{execution_id}", summary="Get an outbox execution")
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


@staff_router.get("/health", summary="Workflow and outbox health")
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
