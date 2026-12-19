import asyncio
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import get_current_user, require_roles, require_staff
from app.models import ImpactAlert, Instructor, Reservation, User
from app.models.identity import UserRole
from app.schemas.differentiators import (
    ImpactOut,
    ImpactReview,
    ImpactSimulate,
    VehicleHealth,
)
from app.services import automation
from app.services.fleet_health import fleet_health
from app.services.telemetry import live_positions

router = APIRouter(tags=["fleet monitoring"])

PUSH_SECONDS = 5
SIGN_IN_SECONDS = 10
POLICY_VIOLATION = 1008
owner_only = require_roles(UserRole.OWNER)


def _positions(db: Session, token: str) -> dict[str, Any]:
    # Checked on every push, so an expired token or a removed owner is cut off.
    db.expire_all()
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    owner_only(get_current_user(credentials, db))
    positions = live_positions(db)
    # Gives the connection back to the pool while the socket waits.
    db.commit()
    return positions


@router.websocket("/telemetry/live")
async def live_map(socket: WebSocket, db: Session = Depends(get_db)) -> None:
    """Simulated positions for the owner map.

    The first message must be {"token": "<access token>"}: browsers cannot send an
    Authorization header here, and a token in the URL would end up in logs.
    """
    await socket.accept()
    try:
        try:
            hello = await asyncio.wait_for(socket.receive_json(), SIGN_IN_SECONDS)
            token = str(hello["token"])
        except (TimeoutError, ValueError, KeyError, TypeError):
            await socket.close(POLICY_VIOLATION, "Send your token first.")
            return
        while True:
            await socket.send_json(await run_in_threadpool(_positions, db, token))
            await asyncio.sleep(PUSH_SECONDS)
    except AppException as exc:
        await socket.close(POLICY_VIOLATION, exc.message)
    except WebSocketDisconnect:
        pass


@router.post(
    "/impact-alerts/simulate",
    status_code=201,
    summary="Simulate an impact on a vehicle on duty and alert the office",
    dependencies=[Depends(require_staff)],
)
def simulate_impact(body: ImpactSimulate, db: Session = Depends(get_db)) -> ImpactOut:
    alert = automation.report_impact(db, body.vehicle_id, body.g_force)
    db.commit()
    return ImpactOut.model_validate(alert)


@router.get("/impact-alerts", summary="Latest alerts; instructors see only their own")
def list_impacts(
    user: User = Depends(
        require_roles(UserRole.OWNER, UserRole.OFFICER, UserRole.INSTRUCTOR)
    ),
    db: Session = Depends(get_db),
) -> list[ImpactOut]:
    alerts = select(ImpactAlert).order_by(ImpactAlert.occurred_at.desc()).limit(50)
    if user.role == UserRole.INSTRUCTOR:
        alerts = (
            alerts.join(Reservation, Reservation.id == ImpactAlert.reservation_id)
            .join(Instructor, Instructor.id == Reservation.instructor_id)
            .where(Instructor.user_id == user.id)
        )
    return [ImpactOut.model_validate(alert) for alert in db.scalars(alerts)]


@router.post(
    "/impact-alerts/{alert_id}/review",
    summary="Instructor: confirm an impact, which tells the family, or dismiss it",
)
def review_impact(
    alert_id: UUID,
    body: ImpactReview,
    user: User = Depends(require_roles(UserRole.INSTRUCTOR)),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    queued = automation.review_impact(db, user, alert_id, body.outcome)
    db.commit()
    return {"family_messages_queued": queued}


@router.get(
    "/fleet/health",
    summary="Health score and running cost per km of each vehicle",
    dependencies=[Depends(require_staff)],
)
def get_fleet_health(
    days: int = Query(default=90, ge=1, le=366), db: Session = Depends(get_db)
) -> list[VehicleHealth]:
    return fleet_health(db, days)
