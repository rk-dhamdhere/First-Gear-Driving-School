from collections.abc import Callable
from secrets import compare_digest
from uuid import UUID

from fastapi import Depends
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException
from app.db.session import get_db
from app.models import Instructor, Learner, Lesson, ParentLearnerLink, Reservation, User
from app.models.identity import UserRole
from app.services.auth import read_access_token

STAFF = (UserRole.OWNER, UserRole.OFFICER)

bearer = HTTPBearer(auto_error=False)
service_key = APIKeyHeader(name="X-Service-Key", auto_error=False)


def require_service_key(key: str | None = Depends(service_key)) -> None:
    """For n8n only. Gives no access to staff endpoints."""
    if key is None or not compare_digest(
        key.encode(), settings.n8n_service_api_key.encode()
    ):
        raise AppException(401, "Invalid service key.")


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    user_id = read_access_token(credentials.credentials) if credentials else None
    # Read on every request, so a role change or deactivation applies at once.
    user = db.get(User, user_id) if user_id else None
    if user is None or not user.is_active:
        raise AppException(
            401, "Not authenticated.", {"WWW-Authenticate": "Bearer"}
        )
    return user


def require_roles(*roles: UserRole) -> Callable[..., User]:
    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise AppException(403, "You do not have permission to do this.")
        return user

    return dependency


require_staff = require_roles(*STAFF)


def visible_learners(user: User) -> Select[tuple[Learner]]:
    """The one rule for whose records a user may see."""
    learners = select(Learner)
    match user.role:
        case UserRole.OWNER | UserRole.OFFICER:
            return learners
        case UserRole.LEARNER:
            return learners.where(Learner.user_id == user.id)
        case UserRole.PARENT:
            return learners.where(
                Learner.id.in_(
                    select(ParentLearnerLink.learner_id).where(
                        ParentLearnerLink.parent_user_id == user.id,
                        ParentLearnerLink.consent_granted_by_learner,
                        ParentLearnerLink.revoked_at.is_(None),
                    )
                )
            )
        case UserRole.INSTRUCTOR:
            return learners.where(
                Learner.id.in_(
                    select(Lesson.learner_id)
                    .join(Reservation, Reservation.id == Lesson.reservation_id)
                    .join(Instructor, Instructor.id == Reservation.instructor_id)
                    .where(Instructor.user_id == user.id, Reservation.is_active)
                )
            )


def learner_access(*roles: UserRole) -> Callable[..., Learner]:
    """Load the learner in the path if the user has one of `roles` and may see them."""

    def dependency(
        learner_id: UUID,
        user: User = Depends(require_roles(*roles)),
        db: Session = Depends(get_db),
    ) -> Learner:
        learner = db.scalar(visible_learners(user).where(Learner.id == learner_id))
        if learner is None:
            if user.role in STAFF:
                raise AppException(404, "Learner not found.")
            # Same answer whether or not the learner exists.
            raise AppException(403, "You do not have access to this learner.")
        return learner

    return dependency
