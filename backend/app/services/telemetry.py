"""Simulated GPS. Vehicles are only tracked while a booking has them on duty."""

import math
import random
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import Select, or_, select
from sqlalchemy.orm import Session

from app.models import Lesson, Reservation, TelemetryPing, Vehicle
from app.models.scheduling import ReservationType
from app.models.training import SessionStatus

PING_SECONDS = (10, 15)
SCHOOL_POSITION = (18.5204, 73.8567)  # Pune
KM_PER_DEGREE = 111


def on_duty(now: datetime) -> Select[tuple[Reservation]]:
    """Tracking stops when the slot ends, or sooner if the lesson does."""
    return (
        select(Reservation)
        .outerjoin(Lesson, Lesson.reservation_id == Reservation.id)
        .where(
            Reservation.is_active,
            Reservation.reservation_type.in_(
                [ReservationType.LESSON, ReservationType.RTO_DUTY]
            ),
            Reservation.start_at <= now,
            Reservation.end_at > now,
            or_(
                Lesson.id.is_(None),
                Lesson.status.in_([SessionStatus.BOOKED, SessionStatus.IN_PROGRESS]),
            ),
        )
    )


def last_ping(db: Session, reservation_id: UUID) -> TelemetryPing | None:
    return db.scalar(
        select(TelemetryPing)
        .where(TelemetryPing.reservation_id == reservation_id)
        .order_by(TelemetryPing.recorded_at.desc())
        .limit(1)
    )


def simulate_pings(db: Session, now: datetime | None = None) -> list[TelemetryPing]:
    """Move every vehicle on duty a little, in a random direction."""
    now = now or datetime.now(UTC)
    pings = []
    for reservation in db.scalars(on_duty(now)).all():
        previous = last_ping(db, reservation.id)
        latitude, longitude = SCHOOL_POSITION
        speed = random.uniform(0, 40)
        if previous:
            hours = (now - previous.recorded_at).total_seconds() / 3600
            step = speed * hours / KM_PER_DEGREE
            heading = random.uniform(0, 2 * math.pi)
            latitude = previous.latitude + step * math.cos(heading)
            longitude = previous.longitude + step * math.sin(heading)
        pings.append(
            TelemetryPing(
                vehicle_id=reservation.vehicle_id,
                reservation_id=reservation.id,
                recorded_at=now,
                latitude=round(latitude, 6),
                longitude=round(longitude, 6),
                speed_kmh=round(speed, 1),
                is_simulated=True,
            )
        )
    db.add_all(pings)
    db.flush()
    return pings


def live_positions(db: Session, now: datetime | None = None) -> dict[str, Any]:
    """What the owner map receives. Only vehicles on duty right now."""
    now = now or datetime.now(UTC)
    duty = on_duty(now).with_only_columns(Reservation.id)
    rows = db.execute(
        select(TelemetryPing, Vehicle.name)
        .join(Vehicle, Vehicle.id == TelemetryPing.vehicle_id)
        .where(TelemetryPing.reservation_id.in_(duty))
        .distinct(TelemetryPing.reservation_id)
        .order_by(TelemetryPing.reservation_id, TelemetryPing.recorded_at.desc())
    )
    return {
        "type": "positions",
        "is_simulated": True,
        "vehicles": [
            {
                "vehicle_id": str(ping.vehicle_id),
                "name": name,
                "latitude": ping.latitude,
                "longitude": ping.longitude,
                "speed_kmh": ping.speed_kmh,
                "recorded_at": ping.recorded_at.astimezone(UTC).isoformat(),
                "is_simulated": ping.is_simulated,
            }
            for ping, name in rows
        ],
    }
