"""Offers a cancelled lesson's slot to one waiting learner at a time, oldest first."""

from datetime import datetime, timedelta

from sqlalchemy import ColumnElement, or_, select
from sqlalchemy.orm import Session

from app.models import (
    Enrollment,
    Instructor,
    Learner,
    Lesson,
    Package,
    Reservation,
    Vehicle,
    WaitlistEntry,
    WaitlistOffer,
)
from app.models.onboarding import EnrollmentStatus
from app.models.scheduling import Gender, ReservationType
from app.services.automation import SCHOOL_TIMEZONE, slot_text
from app.services.booking import Booking, find_free_slots, lessons_left
from app.services.outbox import notify

OFFER_LIFETIME = timedelta(minutes=30)
# Learners book at least 3 hours ahead, so an offer must end before that.
MIN_NOTICE = timedelta(hours=3) + OFFER_LIFETIME
BUFFER_MIN = 15


def _same_slot(freed: Reservation) -> ColumnElement[bool]:
    """A slot can be booked and cancelled more than once, each time with its own row."""
    return WaitlistOffer.reservation_id.in_(
        select(Reservation.id).where(
            Reservation.start_at == freed.start_at,
            Reservation.vehicle_id == freed.vehicle_id,
            Reservation.instructor_id == freed.instructor_id,
        )
    )


def _fits(
    db: Session, freed: Reservation, enrollment: Enrollment, learner: Learner
) -> bool:
    """Still free for this learner, by the same rules as the list of free slots."""
    booking = Booking(
        learner_id=learner.id,
        vehicle_id=freed.vehicle_id,
        instructor_id=freed.instructor_id,
        start_at=freed.start_at,
        end_at=freed.start_at + timedelta(minutes=enrollment.lesson_duration_min),
        not_before=freed.start_at,
        not_after=freed.start_at,
        buffer_min=BUFFER_MIN,
        fixed=("vehicle_id", "instructor_id"),
    )
    return lessons_left(db, enrollment) > 0 and bool(
        find_free_slots(db, booking, days=0, limit=1)
    )


def _next_in_line(
    db: Session, freed: Reservation
) -> tuple[WaitlistEntry, Learner] | None:
    starts = freed.start_at.astimezone(SCHOOL_TIMEZONE).time()
    vehicle_type = db.get_one(Vehicle, freed.vehicle_id).vehicle_type
    is_woman = db.get_one(Instructor, freed.instructor_id).gender == Gender.FEMALE
    already_asked = select(WaitlistOffer.entry_id).where(_same_slot(freed))
    gave_it_up = select(Lesson.learner_id).where(Lesson.reservation_id == freed.id)
    waiting = db.execute(
        select(WaitlistEntry, Enrollment, Learner)
        .join(Enrollment, Enrollment.id == WaitlistEntry.enrollment_id)
        .join(Learner, Learner.id == Enrollment.learner_id)
        .join(Package, Package.id == Enrollment.package_id)
        .where(
            WaitlistEntry.closed_at.is_(None),
            WaitlistEntry.from_time <= starts,
            WaitlistEntry.to_time >= starts,
            WaitlistEntry.id.not_in(already_asked),
            Enrollment.status == EnrollmentStatus.ACTIVE,
            or_(Package.vehicle_type.is_(None), Package.vehicle_type == vehicle_type),
            Learner.id.not_in(gave_it_up),
            or_(is_woman, ~Learner.wants_woman_instructor),
        )
        .order_by(WaitlistEntry.created_at, WaitlistEntry.id)
    )
    for entry, enrollment, learner in waiting.all():
        if _fits(db, freed, enrollment, learner):
            return entry, learner
    return None


def offer_freed_slots(db: Session, now: datetime) -> int:
    # shortcut: only cancellations free a slot here, add moved lessons if those stay empty.
    freed_slots = db.scalars(
        select(Reservation)
        .where(
            Reservation.reservation_type == ReservationType.LESSON,
            ~Reservation.is_active,
            Reservation.start_at >= now + MIN_NOTICE,
        )
        .order_by(Reservation.start_at, Reservation.id)
        # Locked, so two runs at once do not make two offers.
        .with_for_update()
    ).all()
    queued = 0
    for freed in freed_slots:
        waiting_for_answer = (
            select(WaitlistOffer.id)
            .where(_same_slot(freed), WaitlistOffer.expires_at > now)
            .limit(1)
        )
        if db.scalar(waiting_for_answer) or not (found := _next_in_line(db, freed)):
            continue
        entry, learner = found
        offer = WaitlistOffer(
            entry_id=entry.id, reservation_id=freed.id, expires_at=now + OFFER_LIFETIME
        )
        db.add(offer)
        db.flush()
        notify(
            db,
            learner,
            "waitlist_offer",
            {
                "name": learner.full_name,
                "start": slot_text(freed.start_at),
                "until": slot_text(offer.expires_at),
            },
            f"waitlist-offer:{offer.id}",
            waitlist_offer_id=offer.id,
        )
        queued += 1
    return queued
