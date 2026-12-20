from fastapi import APIRouter

from app.api.v1.endpoints.attendance import router as attendance_router
from app.api.v1.endpoints.audit import router as audit_router
from app.api.v1.endpoints.auth import router as auth_router
from app.api.v1.endpoints.automation import router as automation_router
from app.api.v1.endpoints.automation import staff_router as automation_staff_router
from app.api.v1.endpoints.billing import router as billing_router
from app.api.v1.endpoints.breakdowns import router as breakdowns_router
from app.api.v1.endpoints.documents import router as documents_router
from app.api.v1.endpoints.enquiries import router as enquiries_router
from app.api.v1.endpoints.enrollments import router as enrollments_router
from app.api.v1.endpoints.fleet import router as fleet_router
from app.api.v1.endpoints.fleet_monitoring import router as fleet_monitoring_router
from app.api.v1.endpoints.finance import router as finance_router
from app.api.v1.endpoints.health import router as health_router
from app.api.v1.endpoints.learners import router as learners_router
from app.api.v1.endpoints.lesson_proofs import router as lesson_proofs_router
from app.api.v1.endpoints.outbox import router as outbox_router
from app.api.v1.endpoints.notifications import router as notifications_router
from app.api.v1.endpoints.owner_kpis import router as owner_kpis_router
from app.api.v1.endpoints.packages import router as packages_router
from app.api.v1.endpoints.parents import router as parents_router
from app.api.v1.endpoints.passports import router as passports_router
from app.api.v1.endpoints.payments import router as payments_router
from app.api.v1.endpoints.readiness import router as readiness_router
from app.api.v1.endpoints.reservations import router as reservations_router
from app.api.v1.endpoints.rto_cases import router as rto_cases_router
from app.api.v1.endpoints.scorecards import router as scorecards_router
from app.api.v1.endpoints.waitlist import router as waitlist_router
from app.api.v1.endpoints.theory import router as theory_router
from app.api.v1.endpoints.training import router as training_router
from app.api.v1.endpoints.advanced import router as advanced_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(audit_router)
api_router.include_router(learners_router)
api_router.include_router(parents_router)
api_router.include_router(documents_router)
api_router.include_router(enrollments_router)
api_router.include_router(fleet_router)
api_router.include_router(reservations_router)
api_router.include_router(waitlist_router)
api_router.include_router(rto_cases_router)
api_router.include_router(scorecards_router)
api_router.include_router(training_router)
api_router.include_router(attendance_router)
api_router.include_router(theory_router)
api_router.include_router(billing_router)
api_router.include_router(finance_router)
api_router.include_router(enquiries_router)
api_router.include_router(packages_router)
api_router.include_router(breakdowns_router)
api_router.include_router(lesson_proofs_router)
api_router.include_router(readiness_router)
api_router.include_router(passports_router)
api_router.include_router(fleet_monitoring_router)
api_router.include_router(payments_router)
api_router.include_router(owner_kpis_router)
api_router.include_router(automation_router)
api_router.include_router(automation_staff_router)
api_router.include_router(outbox_router)
api_router.include_router(notifications_router)
api_router.include_router(advanced_router)
