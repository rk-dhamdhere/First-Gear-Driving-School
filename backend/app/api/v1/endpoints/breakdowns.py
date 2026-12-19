from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_roles, require_staff
from app.models import User
from app.models.identity import UserRole
from app.schemas.automation import BreakdownConfirm, BreakdownCreate
from app.services import automation

router = APIRouter(prefix="/breakdowns", tags=["breakdowns"])


@router.post("", summary="Report a breakdown and alert the office", status_code=201)
def report_breakdown(
    body: BreakdownCreate,
    reporter: User = Depends(
        require_roles(UserRole.OWNER, UserRole.OFFICER, UserRole.INSTRUCTOR)
    ),
    db: Session = Depends(get_db),
) -> dict[str, UUID]:
    incident = automation.report_breakdown(db, reporter, **body.model_dump())
    db.commit()
    return {"id": incident.id}


@router.post(
    "/{incident_id}/confirm",
    summary="Inform the learners of these bookings. Reassign the bookings first.",
)
def confirm_breakdown(
    incident_id: UUID,
    body: BreakdownConfirm,
    actor: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    queued = automation.confirm_breakdown(db, actor, incident_id, body.reservation_ids)
    db.commit()
    return {"queued": queued}
