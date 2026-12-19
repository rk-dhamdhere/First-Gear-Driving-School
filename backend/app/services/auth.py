"""Phone + OTP login and access tokens.

Print the current code of a phone (development only): python -m app.services.auth +91...
"""

import hmac
import sys
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException
from app.core.security import otp_code, sign
from app.db.session import SessionLocal
from app.models import OtpSession, User
from app.services.events import record
from app.services.outbox import notify

OTP_TTL = timedelta(minutes=5)
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_AFTER = timedelta(seconds=60)
OTP_MAX_PER_HOUR = 5
JWT_ALGORITHM = "HS256"


def _otp_hash(session_id: UUID, code: str) -> str:
    return sign(f"otp-hash:{session_id}:{code}")


def _latest_session(phone: str):
    return (
        select(OtpSession)
        .where(OtpSession.phone == phone)
        .order_by(OtpSession.created_at.desc())
        .limit(1)
    )


def request_otp(db: Session, phone: str) -> None:
    """Behaves the same for an unknown phone, so it does not reveal who has an account."""
    # shortcut: limits are per phone only, add a per-IP limit at the proxy before going public
    db.execute(select(func.pg_advisory_xact_lock(func.hashtext(phone))))
    now = db.scalar(select(func.now()))
    recent = db.scalars(
        select(OtpSession.created_at)
        .where(OtpSession.phone == phone, OtpSession.created_at > now - timedelta(hours=1))
        .order_by(OtpSession.created_at.desc())
    ).all()
    wait = timedelta(0)
    if recent:
        wait = recent[0] + OTP_RESEND_AFTER - now
    if len(recent) >= OTP_MAX_PER_HOUR:
        wait = max(wait, recent[OTP_MAX_PER_HOUR - 1] + timedelta(hours=1) - now)
    if wait > timedelta(0):
        raise AppException(
            429,
            "Too many code requests. Please try again later.",
            {"Retry-After": str(int(wait.total_seconds()) + 1)},
        )

    session_id = uuid4()
    otp_session = OtpSession(
        id=session_id,
        phone=phone,
        otp_hash=_otp_hash(session_id, otp_code(session_id)),
        expires_at=now + OTP_TTL,
    )
    db.add(otp_session)
    record(db, None, "otp.requested", otp_session)
    user = db.scalar(select(User).where(User.phone == phone, User.is_active))
    if user is not None:
        # outbox.claim() fills in the real code when it is sent.
        notify(
            db,
            user,
            "login_code",
            {"code": "******"},
            f"login_code:{session_id}",
            otp_session_id=session_id,
        )
    db.commit()


def verify_otp(db: Session, phone: str, code: str) -> User:
    # The row lock makes a code single-use even when it is sent twice at once.
    otp_session = db.scalar(_latest_session(phone).with_for_update())
    now = db.scalar(select(func.clock_timestamp()))
    user = None
    if (
        otp_session is not None
        and otp_session.consumed_at is None
        and otp_session.expires_at > now
        and otp_session.attempts < OTP_MAX_ATTEMPTS
    ):
        if hmac.compare_digest(otp_session.otp_hash, _otp_hash(otp_session.id, code)):
            otp_session.consumed_at = now
            user = db.scalar(select(User).where(User.phone == phone, User.is_active))
        else:
            otp_session.attempts += 1
            record(db, None, "auth.otp_failed", otp_session)
    if user is not None:
        record(db, user, "auth.login", user)
    # Also on failure: the attempt count must survive the error response.
    db.commit()
    if user is None:
        raise AppException(401, "Invalid or expired code.")
    return user


def create_access_token(user: User) -> str:
    expires_at = datetime.now(UTC) + timedelta(minutes=settings.jwt_expires_minutes)
    return jwt.encode(
        {"sub": str(user.id), "exp": expires_at},
        settings.jwt_secret,
        algorithm=JWT_ALGORITHM,
    )


def read_access_token(token: str) -> UUID | None:
    try:
        claims = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["exp", "sub"]},
        )
        return UUID(claims["sub"])
    except (jwt.InvalidTokenError, ValueError):
        return None


if __name__ == "__main__":
    if settings.environment != "development":
        sys.exit("Only available in development.")
    with SessionLocal() as session:
        latest = session.scalar(_latest_session(sys.argv[1]))
    print(otp_code(latest.id) if latest else "No code was requested for this phone.")
