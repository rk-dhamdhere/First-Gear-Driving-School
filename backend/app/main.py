import asyncio
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator
from uuid import uuid4

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.router import api_router
from app.api.v1.endpoints.fleet_monitoring import (
    POLICY_VIOLATION,
    PUSH_SECONDS,
    SIGN_IN_SECONDS,
)
from app.api.v1.endpoints.notifications import inbox_state
from app.core.config import settings
from app.core.exceptions import AppException
from app.core.logging import configure_logging, get_logger
from app.db.session import engine, SessionLocal
from app.dependencies.auth import get_current_user

configure_logging(settings.log_level)
logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    logger.info("Starting %s", settings.app_name)
    try:
        yield
    finally:
        logger.info("Shutting down %s", settings.app_name)
        engine.dispose()


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Backend API foundation for the FirstGear driving school management system.",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

@app.middleware("http")
async def correlation_id_middleware(request: Request, call_next: Any) -> Any:
    correlation_id = request.headers.get("X-Correlation-ID") or str(uuid4())
    request.state.correlation_id = correlation_id
    response = await call_next(request)
    response.headers["X-Correlation-ID"] = correlation_id
    return response

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials="*" not in settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


def _inbox(token: str) -> tuple[str, Any]:
    # Signed in again on every check, so an expired token or a removed user is cut off.
    with SessionLocal() as db:
        user = get_current_user(
            HTTPAuthorizationCredentials(scheme="Bearer", credentials=token), db
        )
        return user.role, inbox_state(db, user)


@app.websocket("/ws/notifications")
async def notifications_socket(websocket: WebSocket) -> None:
    """Says when the inbox changed; the app then reads it through the API.

    The first message must be {"token": "<access token>"}, like the live map.
    shortcut: a small query per open app every 5 s, use LISTEN/NOTIFY for hundreds of users.
    """
    await websocket.accept()
    try:
        try:
            hello = await asyncio.wait_for(websocket.receive_json(), SIGN_IN_SECONDS)
            token = str(hello["token"])
        except (TimeoutError, ValueError, KeyError, TypeError):
            await websocket.close(POLICY_VIOLATION, "Send your token first.")
            return
        role, seen = await run_in_threadpool(_inbox, token)
        await websocket.send_json({"type": "connected", "role": role})
        while True:
            try:
                # Waits by listening, so a closed connection is noticed.
                await asyncio.wait_for(websocket.receive_text(), PUSH_SECONDS)
                continue
            except TimeoutError:
                _, state = await run_in_threadpool(_inbox, token)
            if state != seen:
                seen = state
                await websocket.send_json({"type": "notifications"})
    except AppException as exc:
        await websocket.close(POLICY_VIOLATION, exc.message)
    except WebSocketDisconnect:
        pass


@app.exception_handler(AppException)
async def app_exception_handler(_: Request, exc: AppException) -> JSONResponse:
    content: dict[str, Any] = {"success": False, "message": exc.message}
    if exc.code is not None:
        content["error"] = {
            "code": exc.code,
            "message": exc.message,
            "details": exc.details,
        }
    return JSONResponse(
        status_code=exc.status_code,
        content=jsonable_encoder(
            {
                **content,
                **exc.extra,
            }
        ),
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    _: Request, exc: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "success": False,
            "message": "Request validation failed.",
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "Request validation failed.",
                "details": [
                    {key: error[key] for key in ("type", "loc", "msg")}
                    for error in exc.errors()
                ],
            },
            # Without the rejected input, which may hold personal data.
            "details": [
                {key: error[key] for key in ("type", "loc", "msg")}
                for error in exc.errors()
            ],
        },
    )


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(
    _: Request, exc: StarletteHTTPException
) -> JSONResponse:
    message = exc.detail if isinstance(exc.detail, str) else "Request failed."
    return JSONResponse(
        status_code=exc.status_code,
        content={"success": False, "message": message},
        headers=exc.headers,
    )


@app.exception_handler(Exception)
async def unexpected_exception_handler(
    _: Request, _exc: Exception
) -> JSONResponse:
    logger.exception("Unexpected server error")
    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "message": "An internal server error occurred.",
        },
    )
