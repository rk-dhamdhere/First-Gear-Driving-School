from datetime import UTC, date, datetime, time
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models import (
    AuditEvent,
    FuelLog,
    Reservation,
    Vehicle,
    VehicleMaintenanceLog,
)
from app.models.scheduling import ReservationType, VehicleStatus
from app.services.automation import SCHOOL_TIMEZONE


def normalize_registration(value: str) -> str:
    return "".join(value.upper().split())


def status_transition(old: VehicleStatus, new: VehicleStatus) -> bool:
    allowed = {
        VehicleStatus.ACTIVE: {VehicleStatus.ACTIVE, VehicleStatus.MAINTENANCE, VehicleStatus.RETIRED},
        VehicleStatus.MAINTENANCE: {VehicleStatus.ACTIVE, VehicleStatus.MAINTENANCE, VehicleStatus.RETIRED},
        VehicleStatus.RETIRED: {VehicleStatus.RETIRED},
    }
    return new in allowed[old]


def vehicle_history(db: Session, vehicle_id: UUID) -> list[dict]:
    rows = db.scalars(
        select(AuditEvent)
        .where(
            AuditEvent.entity_type == "vehicles",
            AuditEvent.entity_id == vehicle_id,
        )
        .order_by(AuditEvent.created_at.desc())
    ).all()
    return [
        {
            "id": row.id,
            "action": row.action,
            "actor_user_id": row.actor_user_id,
            "details": row.details,
            "created_at": row.created_at,
        }
        for row in rows
    ]


def vehicle_availability(
    db: Session,
    vehicle: Vehicle,
    start_at: datetime,
    end_at: datetime,
) -> dict:
    if start_at >= end_at:
        raise AppException(422, "Start time must be before end time.")

    blockers: list[dict] = []
    operational = vehicle.status.value
    if vehicle.status != VehicleStatus.ACTIVE:
        blockers.append(
            {
                "type": "OPERATIONAL_STATUS",
                "reason": f"Vehicle is {vehicle.status.value}",
            }
        )

    today = datetime.now(UTC).astimezone(SCHOOL_TIMEZONE).date()
    compliance = {}
    for name, label in (
        ("insurance_due_date", "INSURANCE"),
        ("puc_due_date", "PUC"),
        ("service_due_date", "SERVICE"),
    ):
        due = getattr(vehicle, name)
        compliance[name] = "MISSING" if due is None else ("VALID" if due >= today else "EXPIRED")
        if due is not None and due < today:
            blockers.append({"type": label, "reason": f"{label} expired"})

    reservations = db.scalars(
        select(Reservation)
        .where(
            Reservation.is_active,
            Reservation.vehicle_id == vehicle.id,
            Reservation.start_at < end_at,
            Reservation.end_at > start_at,
        )
        .order_by(Reservation.start_at)
    ).all()
    for row in reservations:
        blockers.append(
            {
                "type": row.reservation_type.value,
                "reason": "Vehicle is blocked by a reservation",
                "start": row.start_at.isoformat(),
                "end": row.end_at.isoformat(),
                "reservation_id": str(row.id),
            }
        )

    return {
        "vehicle_id": vehicle.id,
        "registration_number": vehicle.registration_number,
        "vehicle_name": vehicle.name,
        "requested_start": start_at,
        "requested_end": end_at,
        "available": not blockers,
        "availability_status": "AVAILABLE" if not blockers else "UNAVAILABLE",
        "available_slots": [] if blockers else [{"start": start_at, "end": end_at}],
        "unavailable_slots": [
            {"start": row["start"], "end": row["end"]}
            for row in blockers
            if "start" in row
        ],
        "blocking_reasons": blockers,
        "operational_status": operational,
        "compliance_status": compliance,
    }
