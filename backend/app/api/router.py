from fastapi import APIRouter

from app.api.v1.endpoints.automation import router as automation_router
from app.api.v1.endpoints.breakdowns import router as breakdowns_router
from app.api.v1.endpoints.enquiries import router as enquiries_router
from app.api.v1.endpoints.enrollments import router as enrollments_router
from app.api.v1.endpoints.documents import router as documents_router
from app.api.v1.endpoints.fleet_monitoring import router as fleet_monitoring_router
from app.api.v1.endpoints.health import router as health_router
from app.api.v1.endpoints.lesson_proofs import router as lesson_proofs_router
from app.api.v1.endpoints.outbox import router as outbox_router
from app.api.v1.endpoints.packages import router as packages_router
from app.api.v1.endpoints.passports import router as passports_router
from app.api.v1.endpoints.payments import router as payments_router
from app.api.v1.endpoints.readiness import router as readiness_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health_router)
api_router.include_router(automation_router)
api_router.include_router(outbox_router)
api_router.include_router(enquiries_router)
api_router.include_router(packages_router)
api_router.include_router(enrollments_router)
api_router.include_router(documents_router)
api_router.include_router(breakdowns_router)
api_router.include_router(lesson_proofs_router)
api_router.include_router(readiness_router)
api_router.include_router(passports_router)
api_router.include_router(fleet_monitoring_router)
api_router.include_router(payments_router)
