from collections.abc import Callable
from secrets import compare_digest
from uuid import UUID

import jwt
from fastapi import Depends
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException
from app.db.session import get_db
from app.models import User
from app.models.identity import UserRole

_service_key = APIKeyHeader(name="X-Service-Key", auto_error=False)
_bearer = HTTPBearer(auto_error=False)


def require_service_key(key: str | None = Depends(_service_key)) -> None:
    """For n8n only. Gives no access to staff endpoints."""
    if key is None or not compare_digest(
        key.encode(), settings.n8n_service_api_key.encode()
    ):
        raise AppException(401, "Invalid service key.")


def require_role(*roles: UserRole) -> Callable[..., User]:
    """Expects an HS256 token with `sub` (the user ID) and `exp`.

    The role is read from the database, so a demoted or deactivated user loses
    access before the token expires.
    """

    def current_user(
        token: HTTPAuthorizationCredentials | None = Depends(_bearer),
        db: Session = Depends(get_db),
    ) -> User:
        unauthorized = AppException(
            401, "Sign in again.", headers={"WWW-Authenticate": "Bearer"}
        )
        if token is None:
            raise unauthorized
        try:
            claims = jwt.decode(
                token.credentials,
                settings.jwt_secret,
                algorithms=["HS256"],
                options={"require": ["sub", "exp"]},
            )
            user_id = UUID(claims["sub"])
        except (jwt.InvalidTokenError, ValueError) as exc:
            raise unauthorized from exc
        user = db.get(User, user_id)
        if user is None or not user.is_active:
            raise unauthorized
        if user.role not in roles:
            raise AppException(403, "You do not have access to this.")
        return user

    return current_user


require_staff = require_role(UserRole.OWNER, UserRole.OFFICER)
