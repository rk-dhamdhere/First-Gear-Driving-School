from fastapi import APIRouter

from app.api.v1.endpoints.automation import router as automation_router
from app.api.v1.endpoints.breakdowns import router as breakdowns_router
from app.api.v1.endpoints.enquiries import router as enquiries_router
from app.api.v1.endpoints.health import router as health_router
from app.api.v1.endpoints.outbox import router as outbox_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health_router)
api_router.include_router(automation_router)
api_router.include_router(outbox_router)
api_router.include_router(enquiries_router)
api_router.include_router(breakdowns_router)
