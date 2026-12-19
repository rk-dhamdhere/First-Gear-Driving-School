"""For n8n only, authenticated with the service key."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_service_key
from app.models.reliability import OutboxStatus
from app.schemas.automation import ClaimResponse, DeliveryReport, OptOut
from app.services import automation, outbox, waitlist

router = APIRouter(
    prefix="/automation",
    tags=["automation (n8n)"],
    dependencies=[Depends(require_service_key)],
)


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
