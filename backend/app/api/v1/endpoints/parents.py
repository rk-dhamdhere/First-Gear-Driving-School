from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import STAFF, get_current_user, learner_access
from app.models import Learner, ParentLearnerLink, User
from app.models.identity import UserRole
from app.schemas.parents import ParentCreate, ParentLinkOut
from app.services.events import record, tell

router = APIRouter(prefix="/learners/{learner_id}/parents", tags=["parent access"])


def _active_link(db: Session, learner: Learner, link_id: UUID) -> ParentLearnerLink:
    link = db.scalar(
        select(ParentLearnerLink)
        .where(
            ParentLearnerLink.id == link_id,
            ParentLearnerLink.learner_id == learner.id,
            ParentLearnerLink.revoked_at.is_(None),
        )
        .with_for_update()
    )
    if link is None:
        raise AppException(404, "Parent link not found.")
    return link


@router.post("", status_code=201, summary="Link a parent; needs the learner's consent")
def link_parent(
    body: ParentCreate,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ParentLinkOut:
    parent = db.scalar(select(User).where(User.phone == body.phone))
    if parent is not None and (parent.role != UserRole.PARENT or not parent.is_active):
        raise AppException(409, "This phone belongs to another account.")
    try:
        if parent is None:
            parent = User(
                full_name=body.full_name,
                phone=body.phone,
                email=body.email,
                role=UserRole.PARENT,
            )
            db.add(parent)
            db.flush()
            record(db, user, "user.created", parent, {"role": parent.role})
        elif parent.email is None:
            parent.email = body.email
        link = ParentLearnerLink(parent_user_id=parent.id, learner_id=learner.id)
        db.add(link)
        db.flush()
    except IntegrityError as exc:
        raise AppException(409, "This parent is already linked.") from exc
    audit_id = record(db, user, "parent_link.requested", link)
    tell(
        db, audit_id, learner, "parent_access_requested", parent=parent.full_name
    )
    db.commit()
    return link


@router.get("", summary="List active parent links")
def list_parents(
    learner: Learner = Depends(learner_access(*STAFF, UserRole.LEARNER)),
    db: Session = Depends(get_db),
) -> list[ParentLinkOut]:
    return db.scalars(
        select(ParentLearnerLink)
        .where(
            ParentLearnerLink.learner_id == learner.id,
            ParentLearnerLink.revoked_at.is_(None),
        )
        .order_by(ParentLearnerLink.created_at)
    ).all()


@router.post("/{link_id}/consent", summary="Let a parent see my records")
def grant_consent(
    link_id: UUID,
    learner: Learner = Depends(learner_access(UserRole.LEARNER)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ParentLinkOut:
    link = _active_link(db, learner, link_id)
    if not link.consent_granted_by_learner:
        link.consent_granted_by_learner = True
        link.consent_timestamp = datetime.now(UTC)
        audit_id = record(db, user, "parent_link.consent_granted", link)
        parent = db.get_one(User, link.parent_user_id)
        tell(
            db, audit_id, parent, "parent_access_granted", learner=learner.full_name
        )
        db.commit()
    return link


@router.delete("/{link_id}", status_code=204, summary="Revoke a parent's access")
def revoke_link(
    link_id: UUID,
    learner: Learner = Depends(learner_access(*STAFF, UserRole.LEARNER)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    link = _active_link(db, learner, link_id)
    link.revoked_at = datetime.now(UTC)
    record(db, user, "parent_link.revoked", link)
    db.commit()
