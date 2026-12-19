"""Health score and running cost per vehicle, from records only (no simulated GPS)."""

from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import func, select, union_all
from sqlalchemy.orm import Session

from app.models import (
    BreakdownIncident,
    FuelLog,
    Lesson,
    LessonProof,
    Reservation,
    Vehicle,
    VehicleMaintenanceLog,
)
from app.models.scheduling import VehicleStatus
from app.schemas.differentiators import Deduction, VehicleHealth
from app.services.automation import SCHOOL_TIMEZONE

# Points lost when each date has passed.
OVERDUE_POINTS = {
    "insurance_due_date": 30,
    "service_due_date": 25,
    "puc_due_date": 15,
}
BREAKDOWN_POINTS = 10
MAX_BREAKDOWN_POINTS = 30


def cost_per_km(cost: Decimal, distance_km: int | None) -> Decimal | None:
    """None (N/A) when no distance is known, instead of a made-up or infinite cost."""
    return round(cost / distance_km, 2) if distance_km else None


def _health(db: Session, vehicle: Vehicle, since: date, today: date) -> VehicleHealth:
    since_at = datetime.combine(since, time.min, SCHOOL_TIMEZONE)
    fuel = (FuelLog.vehicle_id == vehicle.id, FuelLog.filled_at >= since_at)
    work = (
        VehicleMaintenanceLog.vehicle_id == vehicle.id,
        VehicleMaintenanceLog.service_date >= since,
    )
    readings = union_all(
        select(FuelLog.odometer_km).where(*fuel),
        select(VehicleMaintenanceLog.odometer_km).where(*work),
        select(LessonProof.odometer_km)
        .join(Lesson, Lesson.id == LessonProof.lesson_id)
        .join(Reservation, Reservation.id == Lesson.reservation_id)
        .where(
            Reservation.vehicle_id == vehicle.id, LessonProof.verified_at >= since_at
        ),
    ).subquery()
    km = readings.c.odometer_km
    # A single reading gives 0, which is no distance either.
    distance_km = db.scalar(select(func.max(km) - func.min(km)))
    fuel_cost = db.scalar(select(func.coalesce(func.sum(FuelLog.cost), 0)).where(*fuel))
    work_cost = db.scalar(
        select(func.coalesce(func.sum(VehicleMaintenanceLog.cost), 0)).where(*work)
    )
    breakdowns = db.scalar(
        select(func.count()).where(
            BreakdownIncident.vehicle_id == vehicle.id,
            BreakdownIncident.occurred_at >= since_at,
        )
    )

    missing = [name for name in OVERDUE_POINTS if getattr(vehicle, name) is None]
    deductions = [
        Deduction(reason=f"{name} passed", points=points)
        for name, points in OVERDUE_POINTS.items()
        if name not in missing and getattr(vehicle, name) < today
    ]
    if breakdowns:
        deductions.append(
            Deduction(
                reason=f"{breakdowns} breakdown(s)",
                points=min(breakdowns * BREAKDOWN_POINTS, MAX_BREAKDOWN_POINTS),
            )
        )
    return VehicleHealth(
        vehicle_id=vehicle.id,
        name=vehicle.name,
        window_start=since,
        window_end=today,
        health_score=None if missing else 100 - sum(d.points for d in deductions),
        deductions=deductions,
        missing_inputs=missing,
        distance_km=distance_km,
        fuel_cost=fuel_cost,
        maintenance_cost=work_cost,
        cost_per_km=cost_per_km(fuel_cost + work_cost, distance_km),
    )


def fleet_health(db: Session, days: int) -> list[VehicleHealth]:
    today = datetime.now(UTC).astimezone(SCHOOL_TIMEZONE).date()
    vehicles = db.scalars(
        select(Vehicle)
        .where(Vehicle.status != VehicleStatus.RETIRED)
        .order_by(Vehicle.name)
    )
    # shortcut: 4 queries per vehicle, fine for 18; group them if the fleet grows tenfold.
    return [
        _health(db, vehicle, today - timedelta(days=days), today)
        for vehicle in vehicles.all()
    ]
