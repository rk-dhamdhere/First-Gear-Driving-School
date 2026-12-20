from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_roles
from app.models import User
from app.models.identity import UserRole
from app.schemas.differentiators import (
    PassportCreate,
    PassportCreated,
    PassportLink,
    PassportSummary,
    SignOffIn,
)
from app.services import passports

router = APIRouter(tags=["driving passport"])


@router.post(
    "/enrollments/{enrollment_id}/sign-off",
    status_code=201,
    summary="Instructor: sign off a finished course",
)
def sign_off(
    enrollment_id: UUID,
    body: SignOffIn,
    user: User = Depends(require_roles(UserRole.INSTRUCTOR)),
    db: Session = Depends(get_db),
) -> dict[str, UUID]:
    row = passports.sign_off(db, user, enrollment_id, body.public_note)
    db.commit()
    return {"id": row.id}


@router.post(
    "/enrollments/{enrollment_id}/passports",
    status_code=201,
    summary="Learner: consent and create a link to share",
)
def create_passport(
    enrollment_id: UUID,
    body: PassportCreate,
    user: User = Depends(require_roles(UserRole.LEARNER)),
    db: Session = Depends(get_db),
) -> PassportCreated:
    passport, token = passports.create_passport(
        db, user, enrollment_id, body.expires_in_days
    )
    db.commit()
    return PassportCreated(id=passport.id, token=token, expires_at=passport.expires_at)


@router.get(
    "/enrollments/{enrollment_id}/passports",
    summary="Learner: links that still work, so they can be switched off",
)
def list_passports(
    enrollment_id: UUID,
    user: User = Depends(require_roles(UserRole.LEARNER)),
    db: Session = Depends(get_db),
) -> list[PassportLink]:
    return [
        PassportLink.model_validate(row)
        for row in passports.active_passports(db, user, enrollment_id)
    ]


@router.post(
    "/passports/{passport_id}/revoke",
    status_code=204,
    summary="Learner or office: switch a link off",
)
def revoke_passport(
    passport_id: UUID,
    user: User = Depends(
        require_roles(UserRole.LEARNER, UserRole.OWNER, UserRole.OFFICER)
    ),
    db: Session = Depends(get_db),
) -> None:
    passports.revoke_passport(db, user, passport_id)
    db.commit()


@router.get("/passports/{token}", summary="Public: read a shared passport")
def view_passport(
    token: str, response: Response, db: Session = Depends(get_db)
) -> PassportSummary:
    summary = passports.view_passport(db, token)
    # No cached copy may outlive a revoked link, and search engines must not list it.
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Robots-Tag"] = "noindex"
    return summary
