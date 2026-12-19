from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAt, UpdatedAt, UuidPk


class VehicleMaintenanceLog(Base):
    __tablename__ = "vehicle_maintenance_logs"
    __table_args__ = (
        CheckConstraint("cost >= 0 AND odometer_km >= 0", name="non_negative"),
    )

    id: Mapped[UuidPk]
    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"), index=True)
    # The MAINTENANCE block, when the work took the vehicle off the timetable.
    reservation_id: Mapped[UUID | None] = mapped_column(ForeignKey("reservations.id"))
    service_date: Mapped[date]
    description: Mapped[str] = mapped_column(Text)
    odometer_km: Mapped[int]
    cost: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    created_at: Mapped[CreatedAt]


class FuelLog(Base):
    __tablename__ = "fuel_logs"
    __table_args__ = (
        CheckConstraint(
            "litres > 0 AND cost >= 0 AND odometer_km >= 0", name="amounts"
        ),
    )

    id: Mapped[UuidPk]
    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"), index=True)
    filled_at: Mapped[datetime]
    litres: Mapped[Decimal] = mapped_column(Numeric(6, 2))
    cost: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    odometer_km: Mapped[int]
    created_at: Mapped[CreatedAt]


class TrafficFine(Base):
    __tablename__ = "traffic_fines"
    __table_args__ = (CheckConstraint("amount >= 0", name="money"),)

    id: Mapped[UuidPk]
    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"), index=True)
    challan_number: Mapped[str] = mapped_column(String(50), unique=True)
    violation_at: Mapped[datetime]
    description: Mapped[str] = mapped_column(Text)
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    # Both NULL until the fine is traced to whoever was driving.
    reservation_id: Mapped[UUID | None] = mapped_column(ForeignKey("reservations.id"))
    instructor_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("instructors.id"), index=True
    )
    paid_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class BreakdownIncident(Base):
    __tablename__ = "breakdown_incidents"
    __table_args__ = (
        CheckConstraint(
            "replacement_vehicle_id <> vehicle_id", name="replacement_is_another"
        ),
        CheckConstraint("resolved_at >= occurred_at", name="resolved_after_start"),
    )

    id: Mapped[UuidPk]
    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"), index=True)
    # The booking it interrupted, if any.
    reservation_id: Mapped[UUID | None] = mapped_column(ForeignKey("reservations.id"))
    reported_by_user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    replacement_vehicle_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("vehicles.id")
    )
    occurred_at: Mapped[datetime]
    location: Mapped[str | None] = mapped_column(String(500))
    description: Mapped[str] = mapped_column(Text)
    # NULL while the incident is open.
    resolved_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class TelemetryPing(Base):
    """Only for a vehicle on duty. The check stops real and simulated data mixing."""

    __tablename__ = "telemetry_pings"
    __table_args__ = (
        CheckConstraint("is_simulated", name="simulated_only"),
        CheckConstraint(
            "latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180"
            " AND speed_kmh >= 0",
            name="in_range",
        ),
        Index(None, "reservation_id", "recorded_at"),
    )

    id: Mapped[UuidPk]
    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"))
    reservation_id: Mapped[UUID] = mapped_column(ForeignKey("reservations.id"))
    recorded_at: Mapped[datetime]
    latitude: Mapped[float]
    longitude: Mapped[float]
    speed_kmh: Mapped[float]
    is_simulated: Mapped[bool] = mapped_column(server_default=text("true"))


class ImpactOutcome(StrEnum):
    CONFIRMED = "CONFIRMED"
    FALSE_ALARM = "FALSE_ALARM"


class ImpactAlert(Base):
    """The office hears at once; the family only after the instructor confirms."""

    __tablename__ = "impact_alerts"
    __table_args__ = (
        CheckConstraint("is_simulated", name="simulated_only"),
        CheckConstraint("g_force > 0", name="g_force_positive"),
        CheckConstraint(
            "num_nonnulls(outcome, reviewed_at, reviewed_by_user_id) IN (0, 3)",
            name="review_recorded",
        ),
    )

    id: Mapped[UuidPk]
    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"), index=True)
    reservation_id: Mapped[UUID] = mapped_column(ForeignKey("reservations.id"))
    occurred_at: Mapped[datetime]
    g_force: Mapped[float]
    # NULL when the vehicle had sent no ping yet.
    latitude: Mapped[float | None]
    longitude: Mapped[float | None]
    is_simulated: Mapped[bool] = mapped_column(server_default=text("true"))
    outcome: Mapped[ImpactOutcome | None] = mapped_column(
        Enum(ImpactOutcome, name="impact_outcome")
    )
    reviewed_at: Mapped[datetime | None]
    reviewed_by_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[CreatedAt]
