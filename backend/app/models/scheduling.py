from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from sqlalchemy import (
    ARRAY,
    CheckConstraint,
    Computed,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    SmallInteger,
    String,
    text,
)
from sqlalchemy.dialects.postgresql import TSTZRANGE, ExcludeConstraint, Range
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAt, UpdatedAt, UuidPk
from app.models.onboarding import VehicleType, vehicle_type_enum


class VehicleStatus(StrEnum):
    ACTIVE = "ACTIVE"
    MAINTENANCE = "MAINTENANCE"
    RETIRED = "RETIRED"


class Gender(StrEnum):
    FEMALE = "FEMALE"
    MALE = "MALE"
    OTHER = "OTHER"


class ShiftType(StrEnum):
    MORNING = "MORNING"
    EVENING = "EVENING"
    SPLIT = "SPLIT"


class ReservationType(StrEnum):
    LESSON = "LESSON"
    SIMULATOR = "SIMULATOR"
    RTO_DUTY = "RTO_DUTY"
    MAINTENANCE = "MAINTENANCE"
    INSTRUCTOR_OFF = "INSTRUCTOR_OFF"


class WaitlistStatus(StrEnum):
    ACTIVE = "ACTIVE"
    OFFERED = "OFFERED"
    BOOKED = "BOOKED"
    CANCELLED = "CANCELLED"
    EXPIRED = "EXPIRED"


class WaitlistOfferStatus(StrEnum):
    OFFERED = "OFFERED"
    ACCEPTED = "ACCEPTED"
    EXPIRED = "EXPIRED"
    CANCELLED = "CANCELLED"


class Vehicle(Base):
    __tablename__ = "vehicles"
    __table_args__ = (
        CheckConstraint("odometer_km >= 0", name="odometer_non_negative"),
    )

    id: Mapped[UuidPk]
    name: Mapped[str] = mapped_column(String(50), unique=True)
    registration_number: Mapped[str] = mapped_column(String(20), unique=True)
    vehicle_type: Mapped[VehicleType] = mapped_column(vehicle_type_enum)
    model: Mapped[str] = mapped_column(String(100))
    is_dual_control: Mapped[bool]
    status: Mapped[VehicleStatus] = mapped_column(
        Enum(VehicleStatus, name="vehicle_status"), server_default="ACTIVE"
    )
    insurance_due_date: Mapped[date | None]
    puc_due_date: Mapped[date | None]
    service_due_date: Mapped[date | None]
    odometer_km: Mapped[int] = mapped_column(server_default=text("0"))
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class Instructor(Base):
    """Name, phone and active flag live on the linked user."""

    __tablename__ = "instructors"
    __table_args__ = (
        CheckConstraint("hourly_rate >= 0", name="money"),
        CheckConstraint(
            "weekly_off_days <@ ARRAY[1,2,3,4,5,6,7]::smallint[]",
            name="off_days_are_iso_weekdays",
        ),
    )

    id: Mapped[UuidPk]
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), unique=True)
    gender: Mapped[Gender] = mapped_column(Enum(Gender, name="gender"))
    hourly_rate: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    shift_type: Mapped[ShiftType] = mapped_column(Enum(ShiftType, name="shift_type"))
    # ISO weekdays: 1 = Monday, 7 = Sunday.
    weekly_off_days: Mapped[list[int]] = mapped_column(
        ARRAY(SmallInteger), server_default=text("'{}'")
    )
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class Simulator(Base):
    """One row per machine, so each holds one booking at a time."""

    __tablename__ = "simulators"

    id: Mapped[UuidPk]
    name: Mapped[str] = mapped_column(String(50), unique=True)
    is_active: Mapped[bool] = mapped_column(server_default=text("true"))
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


def _no_overlap(resource: str) -> ExcludeConstraint:
    return ExcludeConstraint(
        (resource, "="),
        ("occupied_range", "&&"),
        where=text("is_active"),
        using="gist",
        name=f"ex_reservations_{resource}_overlap",
    )


class Reservation(Base):
    """Every timed use of a vehicle, instructor or simulator. Cancel with is_active."""

    __tablename__ = "reservations"
    __table_args__ = (
        CheckConstraint("end_at > start_at", name="ends_after_start"),
        CheckConstraint("travel_buffer_min >= 0", name="buffer_non_negative"),
        CheckConstraint(
            "CASE reservation_type"
            " WHEN 'SIMULATOR' THEN simulator_id IS NOT NULL AND vehicle_id IS NULL"
            " WHEN 'MAINTENANCE' THEN instructor_id IS NULL"
            " AND num_nonnulls(vehicle_id, simulator_id) = 1"
            " WHEN 'INSTRUCTOR_OFF' THEN instructor_id IS NOT NULL"
            " AND num_nonnulls(vehicle_id, simulator_id) = 0"
            # LESSON and RTO_DUTY
            " ELSE num_nonnulls(vehicle_id, instructor_id) = 2"
            " AND simulator_id IS NULL END",
            name="resources_match_type",
        ),
        _no_overlap("vehicle_id"),
        _no_overlap("instructor_id"),
        _no_overlap("simulator_id"),
    )

    id: Mapped[UuidPk]
    reservation_type: Mapped[ReservationType] = mapped_column(
        Enum(ReservationType, name="reservation_type")
    )
    vehicle_id: Mapped[UUID | None] = mapped_column(ForeignKey("vehicles.id"))
    instructor_id: Mapped[UUID | None] = mapped_column(ForeignKey("instructors.id"))
    simulator_id: Mapped[UUID | None] = mapped_column(ForeignKey("simulators.id"))
    start_at: Mapped[datetime] = mapped_column(index=True)
    end_at: Mapped[datetime]
    travel_buffer_min: Mapped[int] = mapped_column(server_default=text("0"))
    # End is exclusive, so back-to-back slots fit. The UTC round trip is there because
    # generated columns reject timestamptz + interval (it depends on the session timezone).
    occupied_range: Mapped[Range[datetime]] = mapped_column(
        TSTZRANGE,
        Computed(
            "tstzrange(start_at, (end_at AT TIME ZONE 'UTC'"
            " + travel_buffer_min * interval '1 minute') AT TIME ZONE 'UTC')",
            persisted=True,
        ),
    )
    is_active: Mapped[bool] = mapped_column(server_default=text("true"))
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class WaitlistEntry(Base):
    __tablename__ = "waitlist_entries"
    __table_args__ = (
        CheckConstraint("desired_end_at > desired_start_at", name="waitlist_valid_window"),
        CheckConstraint("priority >= 0", name="waitlist_priority_non_negative"),
        Index("ix_waitlist_entries_active", "desired_start_at", "priority"),
    )

    id: Mapped[UuidPk]
    learner_id: Mapped[UUID] = mapped_column(ForeignKey("learners.id"), index=True)
    enrollment_id: Mapped[UUID | None] = mapped_column(ForeignKey("enrollments.id"))
    desired_start_at: Mapped[datetime]
    desired_end_at: Mapped[datetime]
    vehicle_type: Mapped[VehicleType | None] = mapped_column(vehicle_type_enum)
    vehicle_id: Mapped[UUID | None] = mapped_column(ForeignKey("vehicles.id"))
    instructor_id: Mapped[UUID | None] = mapped_column(ForeignKey("instructors.id"))
    communication_consent: Mapped[bool] = mapped_column(server_default=text("false"))
    priority: Mapped[int] = mapped_column(server_default=text("0"))
    status: Mapped[WaitlistStatus] = mapped_column(
        Enum(WaitlistStatus, name="waitlist_status"), server_default="ACTIVE"
    )
    expires_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class WaitlistOffer(Base):
    __tablename__ = "waitlist_offers"
    __table_args__ = (
        CheckConstraint("expires_at > offered_at", name="waitlist_offer_validity"),
        Index("ix_waitlist_offers_entry_status", "entry_id", "status"),
    )

    id: Mapped[UuidPk]
    entry_id: Mapped[UUID] = mapped_column(ForeignKey("waitlist_entries.id"))
    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"))
    instructor_id: Mapped[UUID] = mapped_column(ForeignKey("instructors.id"))
    reservation_id: Mapped[UUID | None] = mapped_column(ForeignKey("reservations.id"))
    offered_at: Mapped[datetime]
    expires_at: Mapped[datetime]
    status: Mapped[WaitlistOfferStatus] = mapped_column(
        Enum(WaitlistOfferStatus, name="waitlist_offer_status"), server_default="OFFERED"
    )
    accepted_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]
