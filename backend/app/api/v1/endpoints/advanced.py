from datetime import datetime, time, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.api.v1.endpoints.reservations import (
    BOOKING_ROLES,
    DEFAULT_BUFFER_MIN,
    TRIAL_LENGTH_MIN,
    _not_before,
)
from app.dependencies.auth import STAFF, get_current_user, require_roles, visible_learners
from app.models import (
    Enrollment,
    Instructor,
    Invoice,
    Learner,
    LearnerDocument,
    Lesson,
    OutboxEvent,
    Package,
    Payment,
    PaymentAdjustment,
    Reservation,
    User,
    Vehicle,
)
from app.models.identity import UserRole
from app.models.onboarding import EnrollmentStatus, LearnerStatus
from app.models.reliability import OutboxStatus
from app.models.scheduling import VehicleStatus
from app.models.training import SessionStatus
from app.schemas.advanced import RiskAlert, SchedulingRecommendationRequest, SchedulingSuggestion
from app.services.automation import SCHOOL_TIMEZONE
from app.services.booking import OPENS, Booking, booked_for, find_free_slots

router = APIRouter(tags=["advanced"])


@router.get("/dashboard/overview", summary="Unified role-authorized operations overview")
def dashboard_overview(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if user.role == UserRole.PARENT:
        raise AppException(403, "Parent dashboard access is not available.")
    today_start = datetime.combine(
        datetime.now(SCHOOL_TIMEZONE).date(), time.min, SCHOOL_TIMEZONE
    )
    learners = visible_learners(user).with_only_columns(func.count(Learner.id))
    sessions = select(func.count(Reservation.id)).where(
        Reservation.is_active,
        Reservation.start_at >= today_start,
        Reservation.start_at < today_start + timedelta(days=1),
    )
    if user.role == UserRole.LEARNER:
        sessions = sessions.where(
            booked_for(visible_learners(user).with_only_columns(Learner.id))
        )
    elif user.role == UserRole.INSTRUCTOR:
        sessions = sessions.where(
            Reservation.instructor_id.in_(
                select(Instructor.id).where(Instructor.user_id == user.id)
            )
        )
    result: dict[str, Any] = {
        "learner_overview": {
            "total_learners": db.scalar(learners),
            "active_learners": db.scalar(
                learners.where(Learner.status == LearnerStatus.ENROLLED)
            ),
        },
        "scheduling_overview": {"today_sessions": db.scalar(sessions)},
    }
    if user.role in STAFF:
        vehicles = select(func.count(Vehicle.id))
        events = select(func.count(OutboxEvent.id))
        result["fleet_overview"] = {
            "total_vehicles": db.scalar(vehicles),
            "available_vehicles": db.scalar(
                vehicles.where(Vehicle.status == VehicleStatus.ACTIVE)
            ),
        }
        result["automation_overview"] = {
            "failed_workflows": db.scalar(
                events.where(OutboxEvent.status == OutboxStatus.FAILED)
            ),
            "pending_background_jobs": db.scalar(
                events.where(OutboxEvent.status == OutboxStatus.PENDING)
            ),
        }
    if user.role == UserRole.OWNER:
        # After refunds, and for the owner only, like the KPIs.
        paid = db.scalar(select(func.coalesce(func.sum(Payment.amount), 0)))
        adjusted = db.scalar(select(func.coalesce(func.sum(PaymentAdjustment.amount), 0)))
        result["financial_overview"] = {"collections": str(paid + adjusted)}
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
        for row in db.scalars(select(Package).where(Package.is_active, Package.name.ilike(pattern)).limit(limit).offset(offset)).all():
            results.append({"category": "package", "id": str(row.id), "title": row.name})

    if module in (None, "invoices") and user.role in (UserRole.OWNER, UserRole.OFFICER):
        for row in db.scalars(select(Invoice).where(Invoice.invoice_number.ilike(pattern)).limit(limit).offset(offset)).all():
            results.append({"category": "invoice", "id": str(row.id), "title": row.invoice_number})

    return {"query": q, "count": len(results), "items": results[:limit]}


@router.get("/learner-risk", summary="Explainable learner risk indicators")
def learner_risk(
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(*STAFF, UserRole.INSTRUCTOR)),
) -> list[RiskAlert]:
    alerts: list[RiskAlert] = []
    for learner in db.scalars(visible_learners(user).order_by(Learner.created_at.desc()).limit(limit)).all():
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
    today = datetime.now(SCHOOL_TIMEZONE).date()
    maintenance_due = db.scalar(select(func.count()).select_from(Vehicle).where(
        or_(Vehicle.service_due_date <= today, Vehicle.insurance_due_date <= today, Vehicle.puc_due_date <= today)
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
    user: User = Depends(require_roles(*BOOKING_ROLES)),
) -> list[SchedulingSuggestion]:
    learner = db.scalar(visible_learners(user).where(Learner.id == body.learner_id))
    if learner is None:
        raise AppException(404, "Learner not found.")
    minutes = db.scalar(
        select(Enrollment.lesson_duration_min)
        .where(
            Enrollment.learner_id == learner.id,
            Enrollment.status == EnrollmentStatus.ACTIVE,
        )
        .order_by(Enrollment.created_at.desc())
        .limit(1)
    )
    start = datetime.combine(body.start_date, OPENS, SCHOOL_TIMEZONE)
    length = timedelta(minutes=minutes or TRIAL_LENGTH_MIN)
    booking = Booking(
        learner_id=learner.id,
        start_at=start,
        end_at=start + length,
        not_before=_not_before(user),
        buffer_min=DEFAULT_BUFFER_MIN,
        vehicle_type=body.vehicle_type or learner.vehicle_pref,
        wants_woman_instructor=body.wants_woman_instructor
        or learner.wants_woman_instructor,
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
