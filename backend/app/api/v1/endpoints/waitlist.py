from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import STAFF, get_current_user, require_roles, visible_learners
from app.models import (
    AuditEvent,
    Learner,
    Reservation,
    User,
    WaitlistEntry,
    WaitlistOffer,
)
from app.models.identity import UserRole
from app.models.scheduling import (
    ReservationType,
    WaitlistOfferStatus,
    WaitlistStatus,
)
from app.schemas.reliability import (
    WaitlistCreate,
    WaitlistOfferCreate,
    WaitlistOfferOut,
    WaitlistOut,
)

router = APIRouter(prefix="/waitlist", tags=["waitlist"])


@router.post("/entries", status_code=201, summary="Join a waitlist")
def join_waitlist(
    body: WaitlistCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WaitlistOut:
    if body.desired_end_at <= body.desired_start_at:
        raise AppException(422, "The desired end must be after the start.")
    learner = db.scalar(
        visible_learners(user).where(Learner.id == body.learner_id)
    )
    if learner is None:
        raise AppException(403, "You do not have access to this learner.")
    entry = WaitlistEntry(
        learner_id=learner.id,
        enrollment_id=body.enrollment_id,
        desired_start_at=body.desired_start_at,
        desired_end_at=body.desired_end_at,
        vehicle_type=body.vehicle_type,
        vehicle_id=body.vehicle_id,
        instructor_id=body.instructor_id,
        communication_consent=body.communication_consent,
    )
    db.add(entry)
    db.flush()
    db.add(AuditEvent(
        actor_user_id=user.id,
        action="waitlist.joined",
        entity_type="waitlist_entry",
        entity_id=entry.id,
        details={"learner_id": str(learner.id)},
    ))
    db.commit()
    return WaitlistOut.model_validate(entry)


@router.get("/entries", summary="List waitlist entries")
def list_waitlist(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WaitlistOut]:
    query = select(WaitlistEntry)
    if user.role not in STAFF:
        if user.role not in (UserRole.LEARNER, UserRole.PARENT):
            raise AppException(403, "You do not have permission to view waitlists.")
        query = query.where(
            WaitlistEntry.learner_id.in_(visible_learners(user).with_only_columns(Learner.id))
        )
    entries = db.scalars(query.order_by(WaitlistEntry.priority.desc(), WaitlistEntry.created_at)).all()
    return [WaitlistOut.model_validate(entry) for entry in entries]


@router.post("/entries/{entry_id}/cancel", summary="Cancel a waitlist entry")
def cancel_waitlist(
    entry_id: UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WaitlistOut:
    entry = db.get(WaitlistEntry, entry_id)
    if entry is None:
        raise AppException(404, "Waitlist entry not found.")
    learner = db.get_one(Learner, entry.learner_id)
    if user.role not in STAFF and db.scalar(
        visible_learners(user).where(Learner.id == learner.id)
    ) is None:
        raise AppException(403, "You do not have access to this waitlist entry.")
    if entry.status in (WaitlistStatus.BOOKED, WaitlistStatus.CANCELLED):
        raise AppException(409, "This waitlist entry is already closed.")
    entry.status = WaitlistStatus.CANCELLED
    db.query(WaitlistOffer).filter(
        WaitlistOffer.entry_id == entry.id,
        WaitlistOffer.status == WaitlistOfferStatus.OFFERED,
    ).update({"status": WaitlistOfferStatus.CANCELLED})
    db.add(AuditEvent(
        actor_user_id=user.id,
        action="waitlist.cancelled",
        entity_type="waitlist_entry",
        entity_id=entry.id,
        details={},
    ))
    db.commit()
    return WaitlistOut.model_validate(entry)


@router.post("/entries/{entry_id}/offers", status_code=201, summary="Offer the next waitlist slot")
def offer_waitlist_slot(
    entry_id: UUID,
    body: WaitlistOfferCreate,
    user: User = Depends(require_roles(*STAFF)),
    db: Session = Depends(get_db),
) -> WaitlistOfferOut:
    entry = db.get(WaitlistEntry, entry_id, with_for_update=True)
    if entry is None:
        raise AppException(404, "Waitlist entry not found.")
    if entry.status not in (WaitlistStatus.ACTIVE, WaitlistStatus.OFFERED):
        raise AppException(409, "This waitlist entry is not eligible for an offer.")
    now = datetime.now(UTC)
    if entry.communication_consent is False:
        raise AppException(409, "The learner has not opted in to waitlist offers.")
    open_offer = db.scalar(
        select(WaitlistOffer).where(
            WaitlistOffer.entry_id == entry.id,
            WaitlistOffer.status == WaitlistOfferStatus.OFFERED,
        ).with_for_update()
    )
    if open_offer is not None:
        raise AppException(409, "This learner already has an open waitlist offer.")
    offer = WaitlistOffer(
        entry_id=entry.id,
        vehicle_id=body.vehicle_id,
        instructor_id=body.instructor_id,
        offered_at=now,
        expires_at=now + timedelta(minutes=body.expires_in_minutes),
    )
    entry.status = WaitlistStatus.OFFERED
    db.add(offer)
    db.flush()
    db.add(AuditEvent(
        actor_user_id=user.id,
        action="waitlist.offer_created",
        entity_type="waitlist_offer",
        entity_id=offer.id,
        details={"entry_id": str(entry.id), "expires_at": offer.expires_at.isoformat()},
    ))
    db.commit()
    return WaitlistOfferOut.model_validate(offer)


@router.post("/offers/{offer_id}/accept", summary="Accept a waitlist offer atomically")
def accept_waitlist_offer(
    offer_id: UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WaitlistOfferOut:
    offer = db.get(WaitlistOffer, offer_id, with_for_update=True)
    if offer is None:
        raise AppException(404, "Waitlist offer not found.")
    entry = db.get(WaitlistEntry, offer.entry_id, with_for_update=True)
    learner = db.get_one(Learner, entry.learner_id)
    if user.role not in STAFF and db.scalar(
        visible_learners(user).where(Learner.id == learner.id)
    ) is None:
        raise AppException(403, "You do not have access to this offer.")
    now = datetime.now(UTC)
    if offer.status != WaitlistOfferStatus.OFFERED:
        raise AppException(409, "This waitlist offer is no longer available.")
    if offer.expires_at <= now:
        offer.status = WaitlistOfferStatus.EXPIRED
        entry.status = WaitlistStatus.EXPIRED
        db.commit()
        raise AppException(410, "This waitlist offer has expired.")

    conflict = db.scalar(
        select(Reservation.id).where(
            Reservation.is_active,
            Reservation.start_at < entry.desired_end_at,
            Reservation.end_at > entry.desired_start_at,
            (
                Reservation.vehicle_id == offer.vehicle_id
            ) | (
                Reservation.instructor_id == offer.instructor_id
            ),
        ).with_for_update()
    )
    if conflict is not None:
        raise AppException(409, "The offered slot is no longer available.")

    reservation = Reservation(
        reservation_type=ReservationType.LESSON,
        vehicle_id=offer.vehicle_id,
        instructor_id=offer.instructor_id,
        start_at=entry.desired_start_at,
        end_at=entry.desired_end_at,
        travel_buffer_min=15,
    )
    db.add(reservation)
    db.flush()
    offer.reservation_id = reservation.id
    offer.status = WaitlistOfferStatus.ACCEPTED
    offer.accepted_at = now
    entry.status = WaitlistStatus.BOOKED
    db.query(WaitlistOffer).filter(
        WaitlistOffer.entry_id == entry.id,
        WaitlistOffer.id != offer.id,
        WaitlistOffer.status == WaitlistOfferStatus.OFFERED,
    ).update({"status": WaitlistOfferStatus.CANCELLED})
    db.add(AuditEvent(
        actor_user_id=user.id,
        action="waitlist.offer_accepted",
        entity_type="waitlist_offer",
        entity_id=offer.id,
        details={"reservation_id": str(reservation.id)},
    ))
    db.commit()
    return WaitlistOfferOut.model_validate(offer)
