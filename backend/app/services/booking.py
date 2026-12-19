"""Booking rules the database does not enforce, and the 409 answer for a taken slot."""

from collections import defaultdict
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from typing import Any, NoReturn
from uuid import UUID

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.core.config import settings
from app.models import (
    BreakdownIncident,
    Enrollment,
    Instructor,
    Lesson,
    Reservation,
    RtoCase,
    Simulator,
    SimulatorSession,
    User,
    Vehicle,
)
from app.models.onboarding import VehicleType
from app.models.scheduling import Gender, ShiftType, VehicleStatus
from app.models.training import LessonType, SessionStatus
from app.services.automation import SCHOOL_TIMEZONE

OPENS = time.fromisoformat(settings.school_open_time)
CLOSES = time.fromisoformat(settings.school_close_time)

MORNING = (settings.morning_shift_start, settings.morning_shift_end)
EVENING = (settings.evening_shift_start, settings.evening_shift_end)
SHIFT_HOURS = {
    ShiftType.MORNING: [MORNING],
    ShiftType.EVENING: [EVENING],
    # Without a break between the shifts, a lesson may run from one into the other.
    ShiftType.SPLIT: (
        [(MORNING[0], EVENING[1])] if MORNING[1] >= EVENING[0] else [MORNING, EVENING]
    ),
}

SLOT_STEP = timedelta(minutes=15)
SEARCH_DAYS = 7
MAX_ALTERNATIVES = 3

EXCLUSION_VIOLATION = "23P01"
DEADLOCK = "40P01"


@dataclass(frozen=True)
class Booking:
    """A wanted slot, and what may be swapped when looking for another one.

    Uses a vehicle and an instructor, or only a simulator. When searching for free
    slots, a resource may be left out.
    """

    learner_id: UUID
    start_at: datetime
    end_at: datetime
    not_before: datetime
    not_after: datetime | None = None
    buffer_min: int = 0
    on_simulator: bool = False
    vehicle_id: UUID | None = None
    instructor_id: UUID | None = None
    simulator_id: UUID | None = None
    # Only needed without a vehicle_id; None means any type.
    vehicle_type: VehicleType | None = None
    # Resources that must stay as they are, such as ("vehicle_id",).
    fixed: tuple[str, ...] = ()
    wants_woman_instructor: bool = False
    # The reservation being moved: it must not conflict with itself.
    reservation_id: UUID | None = None


def booked_for(learner_ids: Any) -> ColumnElement[bool]:
    """Reservations that need one of these learners to be present."""

    def through_enrollment(model: Any, column: Any) -> Any:
        return (
            select(column)
            .join(Enrollment, Enrollment.id == model.enrollment_id)
            .where(Enrollment.learner_id.in_(learner_ids), column.is_not(None))
        )

    return or_(
        Reservation.id.in_(
            select(Lesson.reservation_id).where(Lesson.learner_id.in_(learner_ids))
        ),
        Reservation.id.in_(
            through_enrollment(SimulatorSession, SimulatorSession.reservation_id)
        ),
        Reservation.id.in_(
            through_enrollment(RtoCase, RtoCase.rto_duty_reservation_id)
        ),
    )


def lessons_left(db: Session, enrollment: Enrollment) -> int:
    used = db.scalar(
        select(func.count()).where(
            Lesson.enrollment_id == enrollment.id,
            Lesson.lesson_type != LessonType.EXTRA,
            or_(Lesson.status != SessionStatus.CANCELLED, Lesson.quota_deducted),
        )
    )
    return enrollment.lesson_quota - used


def _is_open(start: datetime, end: datetime) -> bool:
    start, end = start.astimezone(SCHOOL_TIMEZONE), end.astimezone(SCHOOL_TIMEZONE)
    closing = datetime.combine(start.date(), CLOSES, SCHOOL_TIMEZONE)
    return start.time() >= OPENS and end <= closing


def _is_off(weekly_off_days: list[int], start: datetime) -> bool:
    return start.astimezone(SCHOOL_TIMEZONE).isoweekday() in weekly_off_days


def _on_shift(shift: ShiftType, start: datetime, end: datetime) -> bool:
    start, end = start.astimezone(SCHOOL_TIMEZONE), end.astimezone(SCHOOL_TIMEZONE)
    return any(
        begins <= start.time() and end.time() <= ends
        for begins, ends in SHIFT_HOURS[shift]
    )


# Out of use until the office resolves the breakdown.
BROKEN_DOWN = select(BreakdownIncident.vehicle_id).where(
    BreakdownIncident.resolved_at.is_(None)
)


def _check_simulator(db: Session, booking: Booking) -> None:
    simulator = db.get(Simulator, booking.simulator_id)
    if simulator is None:
        raise AppException(404, "Simulator not found.")
    if not simulator.is_active:
        conflict(db, booking, "This simulator is out of service.")


def _check_car_and_instructor(db: Session, booking: Booking) -> None:
    vehicle = db.get(Vehicle, booking.vehicle_id)
    instructor = db.get(Instructor, booking.instructor_id)
    if vehicle is None or instructor is None:
        raise AppException(404, "Vehicle or instructor not found.")
    if vehicle.status != VehicleStatus.ACTIVE:
        conflict(db, booking, "This vehicle is out of service.")
    if db.scalar(BROKEN_DOWN.where(BreakdownIncident.vehicle_id == vehicle.id).limit(1)):
        conflict(db, booking, "This vehicle has an open breakdown.")
    if not db.get_one(User, instructor.user_id).is_active:
        conflict(db, booking, "This instructor is not available.")
    if _is_off(instructor.weekly_off_days, booking.start_at):
        conflict(db, booking, "This is the instructor's day off.")
    if not _on_shift(instructor.shift_type, booking.start_at, booking.end_at):
        conflict(db, booking, "This is outside the instructor's shift.")


def check_booking(db: Session, booking: Booking) -> None:
    """Lock the learner rows first, so two requests cannot both pass."""
    if not _is_open(booking.start_at, booking.end_at):
        raise AppException(422, "Bookings must be between 6 AM and 8 PM.")
    if booking.start_at < booking.not_before:
        raise AppException(422, "This start time is too soon.")

    if booking.on_simulator:
        _check_simulator(db, booking)
    else:
        _check_car_and_instructor(db, booking)
    if db.scalar(
        select(Reservation.id)
        .where(
            booked_for([booking.learner_id]),
            Reservation.is_active,
            Reservation.id.is_distinct_from(booking.reservation_id),
            Reservation.start_at < booking.end_at,
            Reservation.end_at > booking.start_at,
        )
        .limit(1)
    ):
        conflict(db, booking, "The learner already has a booking at this time.")


def flush_booking(db: Session, booking: Booking | None) -> None:
    """Send the reservation to PostgreSQL, which has the last word on overlaps."""
    try:
        db.flush()
    except DBAPIError as exc:
        # The loser of two simultaneous bookings can get a deadlock instead.
        if getattr(exc.orig, "sqlstate", None) not in (EXCLUSION_VIOLATION, DEADLOCK):
            raise
        db.rollback()
        conflict(db, booking, "This slot has just been taken.")


def conflict(db: Session, booking: Booking | None, message: str) -> NoReturn:
    # The wanted slot may still look free, if the winner has not committed yet.
    alternatives = find_free_slots(db, booking, skip_wanted=True) if booking else []
    raise AppException(409, message, extra={"alternatives": alternatives})


def _starts_by_closeness(booking: Booking, days: int) -> Iterator[datetime]:
    length = booking.end_at - booking.start_at
    first_day = booking.start_at.astimezone(SCHOOL_TIMEZONE).date()
    starts = {booking.start_at}
    for day in range(days + 1):
        start = datetime.combine(first_day + timedelta(days=day), OPENS, SCHOOL_TIMEZONE)
        while _is_open(start, start + length):
            starts.add(start)
            start += SLOT_STEP
    for start in sorted(starts, key=lambda s: (abs(s - booking.start_at), s)):
        if (
            start >= booking.not_before
            and (booking.not_after is None or start <= booking.not_after)
            and _is_open(start, start + length)
        ):
            yield start


def _candidates(
    db: Session, booking: Booking
) -> tuple[dict[str, list[UUID]], dict[UUID, tuple[list[int], ShiftType]]]:
    """Usable IDs, the wanted one first, and each instructor's days off and shift."""
    hours: dict[UUID, tuple[list[int], ShiftType]] = {}
    if booking.on_simulator:
        ids = db.scalars(select(Simulator.id).where(Simulator.is_active))
        pools = {"simulator_id": list(ids)}
    else:
        vehicles = select(Vehicle.id).where(
            Vehicle.status == VehicleStatus.ACTIVE, Vehicle.id.not_in(BROKEN_DOWN)
        )
        vehicle_type = booking.vehicle_type
        if booking.vehicle_id:
            vehicle_type = db.get_one(Vehicle, booking.vehicle_id).vehicle_type
        if vehicle_type:
            vehicles = vehicles.where(Vehicle.vehicle_type == vehicle_type)
        instructors = (
            select(Instructor.id, Instructor.weekly_off_days, Instructor.shift_type)
            .join(User)
            .where(User.is_active)
        )
        if booking.wants_woman_instructor:
            instructors = instructors.where(
                or_(
                    Instructor.gender == Gender.FEMALE,
                    Instructor.id == booking.instructor_id,
                )
            )
        hours = {i: (days, shift) for i, days, shift in db.execute(instructors)}
        pools = {
            "vehicle_id": list(db.scalars(vehicles)),
            "instructor_id": list(hours),
        }
    for field, ids in pools.items():
        wanted = getattr(booking, field)
        if field in booking.fixed:
            pools[field] = [wanted] if wanted in ids else []
        else:
            ids.sort(key=lambda i: i != wanted)
    return pools, hours


def find_free_slots(
    db: Session,
    booking: Booking,
    days: int = SEARCH_DAYS,
    limit: int | None = MAX_ALTERNATIVES,
    skip_wanted: bool = False,
) -> list[dict[str, Any]]:
    """Free slots nearest to the wanted start, one per start time."""
    length = booking.end_at - booking.start_at
    occupied = length + timedelta(minutes=booking.buffer_min)
    window = Range(
        booking.start_at - timedelta(days=1),
        booking.start_at + timedelta(days=days + 1),
    )
    in_window = (
        Reservation.is_active,
        Reservation.id.is_distinct_from(booking.reservation_id),
        Reservation.occupied_range.overlaps(window),
    )
    busy: dict[UUID, list[Range[datetime]]] = defaultdict(list)
    for taken, *resource_ids in db.execute(
        select(
            Reservation.occupied_range,
            Reservation.vehicle_id,
            Reservation.instructor_id,
            Reservation.simulator_id,
        ).where(*in_window)
    ):
        for resource_id in filter(None, resource_ids):
            busy[resource_id].append(taken)
    learner_busy = db.execute(
        select(Reservation.start_at, Reservation.end_at).where(
            *in_window, booked_for([booking.learner_id])
        )
    ).all()
    pools, hours = _candidates(db, booking)

    def is_free(resource_id: UUID, start: datetime) -> bool:
        if resource_id in hours:
            days_off, shift = hours[resource_id]
            if _is_off(days_off, start) or not _on_shift(shift, start, start + length):
                return False
        return all(
            start >= taken.upper or start + occupied <= taken.lower
            for taken in busy[resource_id]
        )

    found = []
    for start in _starts_by_closeness(booking, days):
        if any(start < end and start + length > begin for begin, end in learner_busy):
            continue
        picks = {
            field: next((i for i in ids if is_free(i, start)), None)
            for field, ids in pools.items()
        }
        is_wanted = start == booking.start_at and all(
            picked == getattr(booking, field) for field, picked in picks.items()
        )
        if None in picks.values() or (skip_wanted and is_wanted):
            continue
        found.append({"start_at": start, "end_at": start + length, **picks})
        if len(found) == limit:
            break
    return found
