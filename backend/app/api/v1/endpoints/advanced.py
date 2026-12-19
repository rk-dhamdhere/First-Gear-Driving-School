from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import STAFF, get_current_user, require_roles, visible_learners
from app.models import (
    Enrollment,
    Invoice,
    Learner,
    LearnerDocument,
    Lesson,
    OutboxEvent,
    Package,
    Payment,
    Reservation,
    RtoCase,
    User,
    Vehicle,
)
from app.models.identity import UserRole
from app.models.onboarding import EnrollmentStatus, LearnerStatus
from app.models.reliability import OutboxStatus
from app.models.scheduling import VehicleStatus
from app.models.training import SessionStatus
from app.schemas.advanced import RiskAlert, SchedulingRecommendationRequest, SchedulingSuggestion
from app.services.booking import Booking, find_free_slots

router = APIRouter(tags=["advanced"])


@router.get("/dashboard/overview", summary="Unified role-authorized operations overview")
def dashboard_overview(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    now = datetime.now(UTC)
    today_start = datetime.combine(now.date(), time.min, tzinfo=UTC)
    today_end = today_start + timedelta(days=1)
    learner_query = select(func.count()).select_from(Learner)
    if user.role == UserRole.LEARNER:
        learner_query = learner_query.where(Learner.user_id == user.id)
    elif user.role == UserRole.PARENT:
        raise AppException(403, "Parent dashboard access is not available.")
    elif user.role == UserRole.INSTRUCTOR:
        learner_query = learner_query.where(False)

    total_learners = db.scalar(learner_query) or 0
    active_learners = db.scalar(
        learner_query.where(Learner.status == LearnerStatus.ENROLLED)
    ) or 0
    today_sessions = db.scalar(
        select(func.count()).select_from(Reservation).where(
            Reservation.is_active,
            Reservation.start_at >= today_start,
            Reservation.start_at < today_end,
        )
    ) or 0
    total_vehicles = db.scalar(select(func.count()).select_from(Vehicle)) or 0
    available_vehicles = db.scalar(
        select(func.count()).select_from(Vehicle).where(
            Vehicle.status == VehicleStatus.ACTIVE
        )
    ) or 0
    failed_workflows = db.scalar(
        select(func.count()).select_from(OutboxEvent).where(
            OutboxEvent.status == OutboxStatus.FAILED
        )
    ) or 0
    pending_jobs = db.scalar(
        select(func.count()).select_from(OutboxEvent).where(
            OutboxEvent.status == OutboxStatus.PENDING
        )
    ) or 0
    result: dict[str, Any] = {
        "learner_overview": {
            "total_learners": total_learners,
            "active_learners": active_learners,
        },
        "scheduling_overview": {
            "today_sessions": today_sessions,
        },
        "fleet_overview": {
            "total_vehicles": total_vehicles,
            "available_vehicles": available_vehicles,
        },
        "automation_overview": {
            "failed_workflows": failed_workflows,
            "pending_background_jobs": pending_jobs,
        },
    }
    if user.role in (UserRole.OWNER, UserRole.OFFICER):
        payments = db.scalar(select(func.coalesce(func.sum(Payment.amount), 0))) or Decimal(0)
        result["financial_overview"] = {"collections": str(payments)}
    return result


@router.get("/search", summary="Unified authorized search")
def global_search(
    q: str = Query(min_length=2, max_length=100),
    module: str | None = Query(default=None, max_length=30),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    pattern = f"%{q}%"
    results: list[dict[str, Any]] = []

    if module in (None, "learners", "enquiries"):
        for row in db.scalars(
            visible_learners(user).where(
                or_(Learner.full_name.ilike(pattern), Learner.phone.ilike(pattern))
            ).limit(limit).offset(offset)
        ).all():
            results.append({"category": "learner", "id": str(row.id), "title": row.full_name})

    if module in (None, "vehicles") and user.role in (UserRole.OWNER, UserRole.OFFICER, UserRole.INSTRUCTOR):
        for row in db.scalars(
            select(Vehicle).where(
                or_(Vehicle.name.ilike(pattern), Vehicle.registration_number.ilike(pattern))
            ).limit(limit).offset(offset)
        ).all():
            results.append({"category": "vehicle", "id": str(row.id), "title": row.name})

    if module in (None, "packages"):
        for row in db.scalars(select(Package).where(Package.name.ilike(pattern)).limit(limit).offset(offset)).all():
            results.append({"category": "package", "id": str(row.id), "title": row.name})

    if module in (None, "invoices") and user.role in (UserRole.OWNER, UserRole.OFFICER):
        for row in db.scalars(select(Invoice).where(Invoice.invoice_number.ilike(pattern)).limit(limit).offset(offset)).all():
            results.append({"category": "invoice", "id": str(row.id), "title": row.invoice_number})

    return {"query": q, "count": len(results), "items": results[:limit]}


@router.get("/learner-risk", summary="Explainable learner risk indicators")
def learner_risk(
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER, UserRole.INSTRUCTOR)),
) -> list[RiskAlert]:
    alerts: list[RiskAlert] = []
    for learner in db.scalars(select(Learner).limit(limit)).all():
        cancelled = db.scalar(
            select(func.count()).select_from(Lesson).where(
                Lesson.learner_id == learner.id,
                Lesson.status == SessionStatus.CANCELLED,
            )
        ) or 0
        missed_docs = db.scalar(
            select(func.count()).select_from(LearnerDocument).where(
                LearnerDocument.learner_id == learner.id,
                LearnerDocument.status == "PENDING",
            )
        ) or 0
        overdue_payments = db.scalar(
            select(func.count()).select_from(Enrollment).where(
                Enrollment.learner_id == learner.id,
                Enrollment.status == EnrollmentStatus.ACTIVE,
            )
        ) or 0
        score = min(100, cancelled * 15 + missed_docs * 20)
        rules: list[str] = []
        if cancelled:
            rules.append("REPEATED_CANCELLATIONS")
        if missed_docs:
            rules.append("PENDING_DOCUMENTS")
        if rules:
            alerts.append(RiskAlert(
                learner_id=learner.id,
                risk_category="MEDIUM" if score < 60 else "HIGH",
                risk_score=score,
                triggered_rules=rules,
                supporting_evidence={"cancelled_sessions": cancelled, "pending_documents": missed_docs},
                recommended_follow_up_action="Officer to review pending obligations and contact the learner.",
            ))
    return alerts


@router.get("/operational-alerts", summary="Centralized database-derived operational alerts")
def operational_alerts(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
) -> list[dict[str, Any]]:
    alerts: list[dict[str, Any]] = []
    failed = db.scalar(select(func.count()).select_from(OutboxEvent).where(OutboxEvent.status == OutboxStatus.FAILED)) or 0
    if failed:
        alerts.append({"category": "AUTOMATION", "severity": "HIGH", "count": failed, "message": "Failed workflow events require review."})
    maintenance_due = db.scalar(select(func.count()).select_from(Vehicle).where(
        or_(Vehicle.service_due_date <= date.today(), Vehicle.insurance_due_date <= date.today(), Vehicle.puc_due_date <= date.today())
    )) or 0
    if maintenance_due:
        alerts.append({"category": "FLEET_COMPLIANCE", "severity": "HIGH", "count": maintenance_due, "message": "Vehicles have overdue or due compliance records."})
    pending_docs = db.scalar(select(func.count()).select_from(LearnerDocument).where(LearnerDocument.status == "PENDING")) or 0
    if pending_docs:
        alerts.append({"category": "DOCUMENTS", "severity": "WARNING", "count": pending_docs, "message": "Learner documents are pending verification."})
    return alerts


@router.post("/scheduling/recommendations", summary="Rank existing-resource scheduling suggestions")
def scheduling_recommendations(
    body: SchedulingRecommendationRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[SchedulingSuggestion]:
    learner = db.get(Learner, body.learner_id)
    if learner is None:
        raise AppException(404, "Learner not found.")
    start = datetime.combine(body.start_date, time(hour=7), tzinfo=datetime.now(UTC).tzinfo)
    length = timedelta(minutes=45)
    booking = Booking(
        learner_id=learner.id,
        start_at=start,
        end_at=start + length,
        not_before=datetime.now(UTC),
        vehicle_type=body.vehicle_type,
        wants_woman_instructor=body.wants_woman_instructor,
    )
    slots = find_free_slots(db, booking, days=7, limit=10)
    suggestions = []
    for slot in slots[:10]:
        proposed = slot["start_at"]
        suggestions.append(SchedulingSuggestion(
            proposed_date=proposed.date(),
            proposed_start_time=proposed.isoformat(),
            proposed_end_time=slot["end_at"].isoformat(),
            suggested_instructor=slot.get("instructor_id"),
            suggested_vehicle=slot.get("vehicle_id"),
            reason="Nearest free slot with an active vehicle and available instructor.",
            relevant_constraints=["6 AM to 8 PM", "instructor weekly-off", "existing reservations"],
            availability_status="AVAILABLE",
        ))
    return suggestions
