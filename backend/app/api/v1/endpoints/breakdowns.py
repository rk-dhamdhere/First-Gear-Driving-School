from datetime import datetime, UTC
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_roles, require_staff
from app.models import BreakdownIncident, Reservation, User, Vehicle
from app.models.identity import UserRole
from app.models.scheduling import VehicleStatus
from app.core.exceptions import AppException
from app.schemas.automation import BreakdownConfirm, BreakdownCreate
from app.services import automation
from app.services.events import record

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


@router.get("", summary="List breakdown incidents")
def list_breakdowns(
    actor: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER, UserRole.INSTRUCTOR)),
    db: Session = Depends(get_db),
) -> list[dict]:
    statement = select(BreakdownIncident).order_by(BreakdownIncident.occurred_at.desc())
    if actor.role == UserRole.INSTRUCTOR:
        statement = statement.where(BreakdownIncident.reported_by_user_id == actor.id)
    return [
        {
            "id": row.id,
            "vehicle_id": row.vehicle_id,
            "reservation_id": row.reservation_id,
            "reported_by_user_id": row.reported_by_user_id,
            "replacement_vehicle_id": row.replacement_vehicle_id,
            "occurred_at": row.occurred_at,
            "location": row.location,
            "description": row.description,
            "resolved_at": row.resolved_at,
        }
        for row in db.scalars(statement).all()
    ]


@router.post("/{incident_id}/resolve", summary="Resolve a breakdown incident")
def resolve_breakdown(
    incident_id: UUID,
    actor: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
) -> dict:
    incident = db.get(BreakdownIncident, incident_id)
    if incident is None:
        raise AppException(404, "Breakdown not found.")
    if incident.resolved_at is not None:
        raise AppException(409, "Breakdown is already resolved.")
    incident.resolved_at = datetime.now(UTC)
    db.flush()
    record(db, actor, "breakdown.resolved", incident, {"resolved_at": incident.resolved_at.isoformat()})
    db.commit()
    return {"id": incident.id, "resolved_at": incident.resolved_at}


@router.post("/{incident_id}/replace-vehicle", summary="Replace the vehicle on an affected booking")
def replace_breakdown_vehicle(
    incident_id: UUID,
    reservation_id: UUID,
    replacement_vehicle_id: UUID,
    actor: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
) -> dict:
    incident = db.get(BreakdownIncident, incident_id)
    reservation = db.get(Reservation, reservation_id)
    replacement = db.get(Vehicle, replacement_vehicle_id)
    if incident is None:
        raise AppException(404, "Breakdown not found.")
    if reservation is None or not reservation.is_active:
        raise AppException(404, "Affected booking not found.")
    if replacement is None:
        raise AppException(404, "Replacement vehicle not found.")
    if replacement.status != VehicleStatus.ACTIVE:
        raise AppException(409, "Replacement vehicle is not available.")
    if replacement_vehicle_id == incident.vehicle_id:
        raise AppException(409, "Replacement vehicle must be different from the broken-down vehicle.")
    if reservation.vehicle_id != incident.vehicle_id:
        raise AppException(409, "The booking is not using the broken-down vehicle.")
    conflict = db.scalar(
        select(Reservation.id).where(
            Reservation.is_active,
            Reservation.vehicle_id == replacement_vehicle_id,
            Reservation.id != reservation_id,
            Reservation.start_at < reservation.end_at,
            Reservation.end_at > reservation.start_at,
        ).limit(1)
    )
    if conflict:
        raise AppException(409, "Replacement vehicle is not available in this interval.")
    reservation.vehicle_id = replacement_vehicle_id
    incident.replacement_vehicle_id = replacement_vehicle_id
    db.flush()
    record(
        db,
        actor,
        "breakdown.vehicle_replaced",
        incident,
        {"reservation_id": str(reservation_id), "replacement_vehicle_id": str(replacement_vehicle_id)},
    )
    db.commit()
    return {"reservation_id": reservation_id, "replacement_vehicle_id": replacement_vehicle_id}
