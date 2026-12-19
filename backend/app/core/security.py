import hashlib
import hmac
from uuid import UUID

from app.core.config import settings


def sign(message: str) -> str:
    return hmac.new(
        settings.jwt_secret.encode(), message.encode(), hashlib.sha256
    ).hexdigest()


def otp_code(session_id: UUID) -> str:
    """Derived from the session, so no table or log ever holds a usable code."""
    return f"{int(sign(f'otp-code:{session_id}'), 16) % 1_000_000:06}"
