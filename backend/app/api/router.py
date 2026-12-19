from fastapi import APIRouter

from app.api.v1.endpoints.auth import router as auth_router
from app.api.v1.endpoints.automation import router as automation_router
from app.api.v1.endpoints.billing import router as billing_router
from app.api.v1.endpoints.breakdowns import router as breakdowns_router
from app.api.v1.endpoints.documents import router as documents_router
from app.api.v1.endpoints.enquiries import router as enquiries_router
from app.api.v1.endpoints.enrollments import router as enrollments_router
from app.api.v1.endpoints.fleet import router as fleet_router
from app.api.v1.endpoints.health import router as health_router
from app.api.v1.endpoints.learners import router as learners_router
from app.api.v1.endpoints.outbox import router as outbox_router
from app.api.v1.endpoints.parents import router as parents_router
from app.api.v1.endpoints.reservations import router as reservations_router
from app.api.v1.endpoints.rto_cases import router as rto_cases_router
from app.api.v1.endpoints.scorecards import router as scorecards_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(learners_router)
api_router.include_router(parents_router)
api_router.include_router(documents_router)
api_router.include_router(enrollments_router)
api_router.include_router(fleet_router)
api_router.include_router(reservations_router)
api_router.include_router(rto_cases_router)
api_router.include_router(scorecards_router)
api_router.include_router(billing_router)
api_router.include_router(enquiries_router)
api_router.include_router(breakdowns_router)
api_router.include_router(automation_router)
api_router.include_router(outbox_router)
