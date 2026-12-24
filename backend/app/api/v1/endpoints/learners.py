from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import (
    STAFF,
    get_current_user,
    learner_access,
    require_roles,
    visible_learners,
)
from app.models import Learner, User
from app.models.identity import UserRole
from app.models.onboarding import LearnerStatus
from app.schemas.learners import LearnerCreate, LearnerOut, LearnerUpdate, LoginCreate
from app.services.automation import create_enquiry
from app.services.events import record
from app.services.learners import change_status

router = APIRouter(prefix="/learners", tags=["learners"])


@router.post("", status_code=201, summary="Record an enquiry and schedule its follow-ups")
def create_learner(
    body: LearnerCreate,
    user: User = Depends(require_roles(*STAFF)),
    db: Session = Depends(get_db),
) -> LearnerOut:
    learner = create_enquiry(db, **body.model_dump())
    record(db, user, "learner.created", learner)
    db.commit()
    return learner


@router.get("", summary="List the learners the user may see")
def list_learners(
    status: LearnerStatus | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[LearnerOut]:
    learners = visible_learners(user)
    if status is not None:
        learners = learners.where(Learner.status == status)
    return db.scalars(
        learners.order_by(Learner.created_at.desc(), Learner.id)
        .limit(limit)
        .offset(offset)
    ).all()


@router.get("/{learner_id}", summary="Get one learner")
def get_learner(learner: Learner = Depends(learner_access(*UserRole))) -> LearnerOut:
    return learner


@router.patch("/{learner_id}", summary="Edit a learner or move them along")
def update_learner(
    body: LearnerUpdate,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LearnerOut:
    changes = body.model_dump(exclude_unset=True)
    db.refresh(learner, with_for_update=True)
    new_status = changes.pop("status", learner.status)
    if new_status == LearnerStatus.ENROLLED and new_status != learner.status:
        raise AppException(409, "Create an enrollment to enroll a learner.")
    if "email" in changes and learner.user_id is not None:
        if changes["email"] is None:
            raise AppException(
                409, "Login codes go to this email. Change it instead of removing it."
            )
        db.get_one(User, learner.user_id).email = changes["email"]
    for field, value in changes.items():
        setattr(learner, field, value)
    if changes:
        record(db, user, "learner.updated", learner, {"fields": sorted(changes)})
    change_status(db, user, learner, new_status)
    db.commit()
    return learner


@router.post("/{learner_id}/login", status_code=201, summary="Give a learner a login")
def create_learner_login(
    body: LoginCreate,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LearnerOut:
    db.refresh(learner, with_for_update=True)
    if learner.user_id is not None:
        raise AppException(409, "This learner already has a login.")
    # Not everyone has Telegram, so without an email some could never log in.
    if learner.email is None:
        raise AppException(409, "Save the learner's email first. Login codes go there.")
    login = User(
        full_name=learner.full_name,
        phone=body.phone or learner.phone,
        email=learner.email,
        role=UserRole.LEARNER,
    )
    db.add(login)
    try:
        db.flush()
    except IntegrityError as exc:
        raise AppException(409, "This phone already has a login.") from exc
    learner.user_id = login.id
    record(
        db,
        user,
        "user.created",
        login,
        {"role": login.role, "learner_id": str(learner.id)},
    )
    db.commit()
    return learner
