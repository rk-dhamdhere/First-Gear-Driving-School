"""Health score and running cost per vehicle, from records only (no simulated GPS)."""

from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import Any, NamedTuple
from uuid import UUID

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


def day_bounds(start: date, end: date) -> tuple[datetime, datetime]:
    """Both days included, in school time. The second value is exclusive."""
    return (
        datetime.combine(start, time.min, SCHOOL_TIMEZONE),
        datetime.combine(end + timedelta(days=1), time.min, SCHOOL_TIMEZONE),
    )


class RunningCost(NamedTuple):
    distance_km: int | None
    fuel_cost: Decimal
    maintenance_cost: Decimal
    breakdowns: int


def running_costs(db: Session, start: date, end: date) -> dict[UUID, RunningCost]:
    """What each vehicle drove and cost between two days, both included."""
    start_at, end_at = day_bounds(start, end)
    filled = (FuelLog.filled_at >= start_at, FuelLog.filled_at < end_at)
    worked_on = VehicleMaintenanceLog.service_date.between(start, end)
    readings = union_all(
        select(FuelLog.vehicle_id, FuelLog.odometer_km).where(*filled),
        select(
            VehicleMaintenanceLog.vehicle_id, VehicleMaintenanceLog.odometer_km
        ).where(worked_on),
        select(Reservation.vehicle_id, LessonProof.odometer_km)
        .join(Lesson, Lesson.reservation_id == Reservation.id)
        .join(LessonProof, LessonProof.lesson_id == Lesson.id)
        .where(LessonProof.verified_at >= start_at, LessonProof.verified_at < end_at),
    ).subquery()
    km = readings.c.odometer_km

    def per_vehicle(vehicle_id: Any, value: Any, *where: Any) -> dict[UUID, Any]:
        rows = select(vehicle_id, value).where(*where).group_by(vehicle_id)
        return dict(db.execute(rows).tuples().all())

    # A single reading gives 0, which is no distance either.
    distance = per_vehicle(readings.c.vehicle_id, func.max(km) - func.min(km))
    fuel = per_vehicle(FuelLog.vehicle_id, func.sum(FuelLog.cost), *filled)
    work = per_vehicle(
        VehicleMaintenanceLog.vehicle_id,
        func.sum(VehicleMaintenanceLog.cost),
        worked_on,
    )
    breakdowns = per_vehicle(
        BreakdownIncident.vehicle_id,
        func.count(),
        BreakdownIncident.occurred_at >= start_at,
        BreakdownIncident.occurred_at < end_at,
    )
    return {
        vehicle_id: RunningCost(
            distance.get(vehicle_id),
            fuel.get(vehicle_id, Decimal(0)),
            work.get(vehicle_id, Decimal(0)),
            breakdowns.get(vehicle_id, 0),
        )
        for vehicle_id in db.scalars(select(Vehicle.id))
    }


def _health(
    vehicle: Vehicle, running: RunningCost, since: date, today: date
) -> VehicleHealth:
    missing = [name for name in OVERDUE_POINTS if getattr(vehicle, name) is None]
    deductions = [
        Deduction(reason=f"{name} passed", points=points)
        for name, points in OVERDUE_POINTS.items()
        if name not in missing and getattr(vehicle, name) < today
    ]
    if running.breakdowns:
        deductions.append(
            Deduction(
                reason=f"{running.breakdowns} breakdown(s)",
                points=min(running.breakdowns * BREAKDOWN_POINTS, MAX_BREAKDOWN_POINTS),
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
        distance_km=running.distance_km,
        fuel_cost=running.fuel_cost,
        maintenance_cost=running.maintenance_cost,
        cost_per_km=cost_per_km(
            running.fuel_cost + running.maintenance_cost, running.distance_km
        ),
    )


def fleet_health(db: Session, days: int) -> list[VehicleHealth]:
    today = datetime.now(UTC).astimezone(SCHOOL_TIMEZONE).date()
    since = today - timedelta(days=days)
    costs = running_costs(db, since, today)
    vehicles = db.scalars(
        select(Vehicle)
        .where(Vehicle.status != VehicleStatus.RETIRED)
        .order_by(Vehicle.name)
    )
    return [_health(vehicle, costs[vehicle.id], since, today) for vehicle in vehicles]
