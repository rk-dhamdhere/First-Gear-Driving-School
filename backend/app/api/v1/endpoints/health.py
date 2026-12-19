import re
from urllib.parse import urlsplit, urlunsplit

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from fastapi import Depends
from app.dependencies.auth import require_roles
from app.models.identity import UserRole
from app.models import OutboxEvent
from app.models.reliability import OutboxStatus
from sqlalchemy import func, select

from app.core.config import settings
from app.core.exceptions import AppException
from app.core.logging import get_logger
from app.db.session import get_db

router = APIRouter(prefix="/health", tags=["health"])
logger = get_logger(__name__)


def _redact_database_credentials(message: str) -> str:
    url_pattern = re.compile(r"(?P<url>[A-Za-z][A-Za-z0-9+.-]*://[^\s]+)")

    def redact(match: re.Match[str]) -> str:
        candidate = match.group("url").rstrip(".,;)")
        try:
            parts = urlsplit(candidate)
            if parts.username is None:
                return match.group(0)
            hostname = parts.hostname or ""
            if parts.port is not None:
                hostname = f"{hostname}:{parts.port}"
            netloc = f"{parts.username}:***@{hostname}"
            safe_url = urlunsplit(
                (parts.scheme, netloc, parts.path, parts.query, parts.fragment)
            )
            suffix = match.group("url")[len(candidate) :]
            return safe_url + suffix
        except ValueError:
            return "[redacted database URL]"

    return url_pattern.sub(redact, message)


@router.get("", summary="Check API health")
def health_check() -> dict[str, str]:
    return {
        "status": "healthy",
        "service": settings.app_name,
        "version": settings.app_version,
    }


@router.get("/db", summary="Check database connectivity")
def database_health_check(db: Session = Depends(get_db)) -> dict[str, str]:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        message = _redact_database_credentials(str(exc))
        logger.error("Database health check failed (%s): %s", type(exc).__name__, message)
        raise AppException(
            status_code=503,
            message="Database is unavailable.",
        ) from exc

    return {"status": "healthy", "database": "connected"}


@router.get("/live", summary="Liveness probe")
def live() -> dict[str, str]:
    return {"status": "alive"}


@router.get("/ready", summary="Readiness probe")
def ready(db: Session = Depends(get_db)) -> dict[str, str]:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise AppException(503, "Database is unavailable.")
    return {"status": "ready", "database": "connected"}


@router.get("/integrations", summary="Integration health for authorized administrators")
def integrations(
    db: Session = Depends(get_db),
    _: object = Depends(require_roles(UserRole.OWNER)),
) -> dict[str, object]:
    failed = db.scalar(
        select(func.count()).select_from(OutboxEvent).where(
            OutboxEvent.status == OutboxStatus.FAILED
        )
    ) or 0
    pending = db.scalar(
        select(func.count()).select_from(OutboxEvent).where(
            OutboxEvent.status == OutboxStatus.PENDING
        )
    ) or 0
    return {
        "database": "required",
        "n8n": "configured" if settings.n8n_webhook_url else "not_configured",
        "storage": settings.document_storage_backend,
        "outbox": {"pending": pending, "failed": failed},
    }
