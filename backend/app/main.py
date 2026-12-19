from contextlib import asynccontextmanager
from typing import Any, AsyncIterator
from uuid import uuid4

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.router import api_router
from app.core.config import settings
from app.core.exceptions import AppException
from app.core.logging import configure_logging, get_logger
from app.db.session import engine, SessionLocal
from app.services.auth import read_access_token
from app.models import User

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


@app.websocket("/ws/notifications")
async def notifications_socket(websocket: WebSocket, token: str) -> None:
    with SessionLocal() as db:
        try:
            user_id = read_access_token(token)
            user = db.get(User, user_id)
        except Exception:
            user = None
        if user is None or not user.is_active:
            await websocket.close(code=4401)
            return
    await websocket.accept()
    try:
        await websocket.send_json({
            "type": "connected",
            "role": user.role,
        })
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        return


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
