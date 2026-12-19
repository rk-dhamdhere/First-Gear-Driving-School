from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.api.v1.endpoints.reservations import (
    BOOKING_ROLES,
    _active_enrollment,
    book_lesson,
)
from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import get_current_user, learner_access
from app.models import (
    Enrollment,
    Learner,
    Reservation,
    User,
    WaitlistEntry,
    WaitlistOffer,
)
from app.models.training import PickupMode
from app.schemas.reservations import LessonCreate, ReservationOut
from app.schemas.waitlist import (
    WaitlistEntryOut,
    WaitlistJoin,
    WaitlistOfferOut,
    WaitlistOut,
)
from app.services.events import record

router = APIRouter(prefix="/learners/{learner_id}/waitlist", tags=["waitlist"])


def _open_entries(learner: Learner) -> Select[tuple[WaitlistEntry]]:
    return (
        select(WaitlistEntry)
        .join(Enrollment, Enrollment.id == WaitlistEntry.enrollment_id)
        .where(Enrollment.learner_id == learner.id, WaitlistEntry.closed_at.is_(None))
    )


@router.post("", status_code=201, summary="Wait for a lesson at a busy time of day")
def join(
    body: WaitlistJoin,
    learner: Learner = Depends(learner_access(*BOOKING_ROLES)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WaitlistEntryOut:
    # Locked first, so a double click cannot join twice.
    db.refresh(learner, with_for_update=True)
    enrollment = _active_enrollment(db, learner, body.enrollment_id)
    if db.scalar(
        _open_entries(learner).where(WaitlistEntry.enrollment_id == enrollment.id)
    ):
        raise AppException(409, "This enrollment is already on the waitlist.")
    entry = WaitlistEntry(**body.model_dump())
    db.add(entry)
    db.flush()
    record(db, user, "waitlist.joined", entry)
    db.commit()
    return entry


@router.get("", summary="Waitlist entries and the offers that are still open")
def get_waitlist(
    learner: Learner = Depends(learner_access(*BOOKING_ROLES)),
    db: Session = Depends(get_db),
) -> WaitlistOut:
    entries = db.scalars(_open_entries(learner)).all()
    offers = db.execute(
        select(
            WaitlistOffer.id,
            Reservation.start_at,
            Reservation.end_at,
            WaitlistOffer.expires_at,
        )
        .join(Reservation, Reservation.id == WaitlistOffer.reservation_id)
        .where(
            WaitlistOffer.entry_id.in_([entry.id for entry in entries]),
            WaitlistOffer.expires_at > datetime.now(UTC),
        )
        .order_by(WaitlistOffer.expires_at)
    )
    return WaitlistOut(
        entries=[WaitlistEntryOut.model_validate(entry) for entry in entries],
        offers=[WaitlistOfferOut.model_validate(offer) for offer in offers],
    )


@router.delete("/{entry_id}", status_code=204, summary="Leave the waitlist")
def leave(
    entry_id: UUID,
    learner: Learner = Depends(learner_access(*BOOKING_ROLES)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    db.refresh(learner, with_for_update=True)
    entry = db.scalar(_open_entries(learner).where(WaitlistEntry.id == entry_id))
    if entry is None:
        raise AppException(404, "Waitlist entry not found.")
    entry.closed_at = datetime.now(UTC)
    record(db, user, "waitlist.left", entry)
    db.commit()


@router.post(
    "/offers/{offer_id}/accept",
    status_code=201,
    summary="Book the offered slot. The first confirmed booking gets it",
)
def accept(
    offer_id: UUID,
    pickup_mode: PickupMode = PickupMode.SCHOOL,
    learner: Learner = Depends(learner_access(*BOOKING_ROLES)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReservationOut:
    db.refresh(learner, with_for_update=True)
    found = db.execute(
        _open_entries(learner)
        .join(WaitlistOffer, WaitlistOffer.entry_id == WaitlistEntry.id)
        .join(Reservation, Reservation.id == WaitlistOffer.reservation_id)
        .where(WaitlistOffer.id == offer_id)
        .add_columns(WaitlistOffer, Reservation)
    ).one_or_none()
    if found is None:
        raise AppException(404, "Offer not found.")
    entry, offer, freed = found
    now = datetime.now(UTC)
    if offer.expires_at <= now:
        raise AppException(410, "This offer has expired.")
    offer.accepted_at = entry.closed_at = now
    body = LessonCreate(
        vehicle_id=freed.vehicle_id,
        instructor_id=freed.instructor_id,
        start_at=freed.start_at,
        enrollment_id=entry.enrollment_id,
        pickup_mode=pickup_mode,
    )
    # Commits the changes above with the booking, or neither if the slot is gone.
    return book_lesson(body, learner, user, db)
