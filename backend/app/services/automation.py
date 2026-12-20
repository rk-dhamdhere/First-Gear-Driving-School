"""Decides who gets which message. n8n only provides the clock and the delivery.

Every job is safe to repeat: the idempotency key of each message stops duplicates.
"""

from collections.abc import Callable
from datetime import UTC, date, datetime, time, timedelta
from enum import StrEnum
from textwrap import shorten
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.core.config import settings
from app.models import (
    AuditEvent,
    BreakdownIncident,
    Enrollment,
    FollowUpLog,
    ImpactAlert,
    Instructor,
    InternalNotification,
    Learner,
    Lesson,
    LessonScorecard,
    Notification,
    ParentLearnerLink,
    Reservation,
    RtoCase,
    User,
    Vehicle,
)
from app.models.fleet import ImpactOutcome
from app.models.identity import UserRole
from app.models.onboarding import LearnerStatus
from app.models.scheduling import VehicleStatus
from app.models.reliability import (
    FollowUpStep,
    FollowUpStopReason,
    NotificationSeverity,
    NotificationStatus,
)
from app.models.training import RtoStatus, SessionStatus
from app.services.outbox import notify
from app.services.policies import add_calendar_months, follow_up_stop_reason
from app.services.telemetry import last_ping, on_duty

SCHOOL_TIMEZONE = ZoneInfo(settings.school_timezone)
FOLLOW_UP_DELAYS = {
    FollowUpStep.DAY_1: timedelta(days=1),
    FollowUpStep.WEEK_1: timedelta(days=7),
    FollowUpStep.WEEK_2: timedelta(days=14),
}
# Time to answer the last follow-up before the enquiry is closed.
COLD_CLOSE_AFTER = timedelta(days=7)
PUBLIC_ENQUIRIES_PER_HOUR = 30


def _day(value: date) -> str:
    return value.strftime("%d %b %Y")


def slot_text(value: datetime) -> str:
    return value.astimezone(SCHOOL_TIMEZONE).strftime("%a %d %b, %I:%M %p")


def _param(value: str) -> str:
    """WhatsApp rejects line breaks and long texts in a template parameter."""
    return shorten(value, 600, placeholder="...")


def _active_staff(db: Session) -> list[User]:
    return list(
        db.scalars(
            select(User).where(
                User.role.in_([UserRole.OWNER, UserRole.OFFICER]), User.is_active
            )
        )
    )


def create_enquiry(db: Session, now: datetime | None = None, **fields: Any) -> Learner:
    """Add the learner and their three follow-ups in one transaction."""
    now = now or datetime.now(UTC)
    learner = Learner(**fields)
    db.add(learner)
    db.flush()
    db.add_all(
        FollowUpLog(learner_id=learner.id, step=step, due_at=now + delay)
        for step, delay in FOLLOW_UP_DELAYS.items()
    )
    db.flush()
    return learner


def create_public_enquiry(db: Session, phone: str, **fields: Any) -> None:
    """Anyone can call this, so a number is added once and the total per hour is capped."""
    # shortcut: one cap for the whole school, limit per IP address if it is ever reached.
    recent = db.scalar(
        select(func.count())
        .select_from(Learner)
        .where(Learner.created_at > datetime.now(UTC) - timedelta(hours=1))
    )
    if recent >= PUBLIC_ENQUIRIES_PER_HOUR:
        raise AppException(429, "We are getting many requests. Please try again later.")
    if db.scalar(select(Learner.id).where(Learner.phone == phone).limit(1)) is None:
        create_enquiry(db, phone=phone, **fields)


def opt_out(db: Session, phone: str) -> int:
    """Covers everyone on this number: family members may share one."""
    now = datetime.now(UTC)
    learners = db.scalars(
        select(Learner).where(
            Learner.phone == phone, Learner.follow_up_opted_out_at.is_(None)
        )
    ).all()
    for learner in learners:
        learner.follow_up_opted_out_at = now
    db.flush()
    _stop_follow_ups(db, now)
    return len(learners)


def _stop_follow_ups(db: Session, now: datetime) -> None:
    rows = db.execute(
        select(FollowUpLog, Learner)
        .join(Learner, Learner.id == FollowUpLog.learner_id)
        .where(
            FollowUpLog.notification_id.is_(None),
            FollowUpLog.stop_reason.is_(None),
            or_(
                Learner.status != LearnerStatus.ENQUIRY,
                Learner.follow_up_opted_out_at.is_not(None),
            ),
        )
        .with_for_update(of=FollowUpLog)
    ).all()
    for log, learner in rows:
        log.stop_reason = follow_up_stop_reason(learner)
        log.stopped_at = now
    db.flush()


def run_enquiry_follow_ups(db: Session, now: datetime) -> int:
    _stop_follow_ups(db, now)
    due = db.execute(
        select(FollowUpLog, Learner)
        .join(Learner, Learner.id == FollowUpLog.learner_id)
        .where(
            FollowUpLog.notification_id.is_(None),
            FollowUpLog.stop_reason.is_(None),
            FollowUpLog.due_at <= now,
        )
        .order_by(FollowUpLog.due_at.desc())
        .with_for_update(of=FollowUpLog)
    ).all()
    queued: set[UUID] = set()
    for log, learner in due:
        if learner.id in queued:
            log.stop_reason = FollowUpStopReason.SUPERSEDED
            log.stopped_at = now
            continue
        notification = notify(
            db,
            learner,
            f"enquiry_{log.step.lower()}",
            {"name": _param(learner.full_name)},
            f"follow-up:{learner.id}:{log.step}",
            follow_up_id=log.id,
        )
        if notification:
            log.notification_id = notification.id
            queued.add(learner.id)
    db.flush()
    _close_cold_enquiries(db, now)
    return len(queued)


def _close_cold_enquiries(db: Session, now: datetime) -> None:
    """Only once the last follow-up really went out.

    Any edit to the learner restarts the wait, so a reopened enquiry is not closed at once.
    """
    cutoff = now - COLD_CLOSE_AFTER
    cold = db.scalars(
        select(Learner)
        .join(FollowUpLog, FollowUpLog.learner_id == Learner.id)
        .join(Notification, Notification.id == FollowUpLog.notification_id)
        .where(
            Learner.status == LearnerStatus.ENQUIRY,
            Learner.follow_up_opted_out_at.is_(None),
            Learner.updated_at <= cutoff,
            FollowUpLog.step == FollowUpStep.WEEK_2,
            Notification.status.in_(
                [NotificationStatus.SENT, NotificationStatus.DELIVERED]
            ),
            Notification.sent_at <= cutoff,
        )
        .with_for_update(of=Learner)
    ).all()
    for learner in cold:
        learner.status = LearnerStatus.COLD_CLOSED
        db.add(
            AuditEvent(
                action="learner.cold_closed",
                entity_type="learner",
                entity_id=learner.id,
            )
        )
    db.flush()


def _update_licence_statuses(db: Session, today: date) -> None:
    """A booked test is left alone: it is never after the expiry date."""
    cases = db.scalars(
        select(RtoCase)
        .where(
            or_(
                (RtoCase.status == RtoStatus.WAITING)
                & (RtoCase.ll_eligibility_date <= today),
                RtoCase.status.in_(
                    [RtoStatus.WAITING, RtoStatus.ELIGIBLE, RtoStatus.FAILED]
                )
                & (RtoCase.ll_expiry_date < today),
            )
        )
        .with_for_update()
    ).all()
    for case in cases:
        expired = case.ll_expiry_date < today
        case.status = RtoStatus.EXPIRED if expired else RtoStatus.ELIGIBLE
        db.add(
            AuditEvent(
                action=f"rto_case.{case.status.lower()}",
                entity_type="rto_cases",
                entity_id=case.id,
            )
        )
    db.flush()


def run_licence_alerts(db: Session, now: datetime) -> int:
    today = now.astimezone(SCHOOL_TIMEZONE).date()
    _update_licence_statuses(db, today)
    cases = db.execute(
        select(RtoCase, Learner)
        .join(Enrollment, Enrollment.id == RtoCase.enrollment_id)
        .join(Learner, Learner.id == Enrollment.learner_id)
        .where(
            RtoCase.ll_expiry_date >= today,
            RtoCase.status.not_in([RtoStatus.PASSED, RtoStatus.EXPIRED]),
        )
    ).all()
    staff = _active_staff(db)
    queued = 0
    for case, learner in cases:
        if today >= add_calendar_months(case.ll_expiry_date, -1):
            template = "ll_expiring"
        elif today >= case.ll_eligibility_date and case.status in (
            RtoStatus.WAITING,
            RtoStatus.ELIGIBLE,
        ):
            template = "ll_eligible"
        else:
            continue
        params = {
            "name": _param(learner.full_name),
            "expiry": _day(case.ll_expiry_date),
        }
        # The expiry date is in the key, so a renewed licence gets its own alerts.
        key = f"{template}:{case.id}:{case.ll_expiry_date}"
        queued += bool(notify(db, learner, template, params, f"{key}:learner"))
        for user in staff:
            queued += bool(
                notify(db, user, f"{template}_staff", params, f"{key}:{user.id}")
            )
    return queued


def run_lesson_reminders(db: Session, now: datetime) -> int:
    tomorrow = datetime.combine(
        now.astimezone(SCHOOL_TIMEZONE).date() + timedelta(days=1),
        time.min,
        SCHOOL_TIMEZONE,
    )
    rows = db.execute(
        select(Lesson.id, Learner, Reservation.start_at, Vehicle.name)
        .join(Learner, Learner.id == Lesson.learner_id)
        .join(Reservation, Reservation.id == Lesson.reservation_id)
        .join(Vehicle, Vehicle.id == Reservation.vehicle_id)
        .where(
            Lesson.status == SessionStatus.BOOKED,
            Reservation.is_active,
            Reservation.start_at >= tomorrow,
            Reservation.start_at < tomorrow + timedelta(days=1),
        )
    ).all()
    queued = 0
    for lesson_id, learner, start_at, vehicle in rows:
        start_utc = start_at.astimezone(UTC).isoformat()
        queued += bool(
            notify(
                db,
                learner,
                "lesson_reminder",
                {
                    "name": _param(learner.full_name),
                    "start": slot_text(start_at),
                    "vehicle": vehicle,
                },
                # The time is in the key, so a moved lesson gets a new reminder.
                f"lesson-reminder:{lesson_id}:{start_utc}",
                lesson_id=lesson_id,
                start_at=start_utc,
            )
        )
    return queued


def run_lesson_summaries(db: Session, now: datetime) -> int:
    # Columns, not the scorecard object: internal_note must never be loaded here.
    rows = db.execute(
        select(Lesson.id, Learner, Reservation.start_at, LessonScorecard.public_note)
        .join(Lesson, Lesson.id == LessonScorecard.lesson_id)
        .join(Learner, Learner.id == Lesson.learner_id)
        .join(Reservation, Reservation.id == Lesson.reservation_id)
        .where(
            Lesson.status == SessionStatus.COMPLETED,
            LessonScorecard.public_note.regexp_match(r"\S"),
            # Catches up after a short outage without sending old notes.
            LessonScorecard.updated_at >= now - timedelta(days=2),
        )
    ).all()
    queued = 0
    for lesson_id, learner, start_at, public_note in rows:
        queued += bool(
            notify(
                db,
                learner,
                "lesson_summary",
                {
                    "name": _param(learner.full_name),
                    "start": slot_text(start_at),
                    "note": _param(public_note),
                },
                f"lesson-summary:{lesson_id}",
            )
        )
    return queued


def run_vehicle_reminders(db: Session, now: datetime) -> int:
    """Tell the office a month before, a week before, and when a date has passed."""
    today = now.astimezone(SCHOOL_TIMEZONE).date()
    staff = _active_staff(db)
    queued = 0
    for vehicle in db.scalars(
        select(Vehicle).where(Vehicle.status != VehicleStatus.RETIRED)
    ).all():
        for paper, due in (
            ("insurance", vehicle.insurance_due_date),
            ("PUC certificate", vehicle.puc_due_date),
            ("service", vehicle.service_due_date),
        ):
            if due is None or (due - today).days > 30:
                continue
            # The date is in the key, so the next renewal gets its own reminders.
            stage = next(days for days in (0, 7, 30) if (due - today).days <= days)
            key = f"vehicle-due:{vehicle.id}:{paper}:{due}:{stage}"
            params = {"vehicle": vehicle.name, "paper": paper, "due": _day(due)}
            for user in staff:
                queued += bool(
                    notify(db, user, "vehicle_due_staff", params, f"{key}:{user.id}")
                )
    return queued


class Job(StrEnum):
    ENQUIRY_FOLLOW_UPS = "enquiry-follow-ups"
    LICENCE_ALERTS = "licence-alerts"
    LESSON_REMINDERS = "lesson-reminders"
    LESSON_SUMMARIES = "lesson-summaries"
    VEHICLE_REMINDERS = "vehicle-reminders"


JOBS: dict[Job, Callable[[Session, datetime], int]] = {
    Job.ENQUIRY_FOLLOW_UPS: run_enquiry_follow_ups,
    Job.LICENCE_ALERTS: run_licence_alerts,
    Job.LESSON_REMINDERS: run_lesson_reminders,
    Job.LESSON_SUMMARIES: run_lesson_summaries,
    Job.VEHICLE_REMINDERS: run_vehicle_reminders,
}


def report_breakdown(
    db: Session,
    reporter: User,
    vehicle_id: UUID,
    description: str,
    location: str | None = None,
) -> BreakdownIncident:
    """Alert the office only. Learners hear nothing until confirm_breakdown()."""
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise AppException(404, "Vehicle not found.")
    incident = BreakdownIncident(
        vehicle_id=vehicle.id,
        reported_by_user_id=reporter.id,
        occurred_at=datetime.now(UTC),
        location=location,
        description=description,
    )
    db.add(incident)
    db.flush()
    for user in _active_staff(db):
        notify(
            db,
            user,
            "breakdown_staff",
            {
                "vehicle": vehicle.name,
                "location": _param(location or "") or "not given",
                "details": _param(description),
            },
            f"breakdown:{incident.id}:{user.id}",
        )
    db.add_all(
        InternalNotification(
            audience_role=role,
            category="breakdown",
            severity=NotificationSeverity.CRITICAL,
            title=f"Breakdown SOS: {vehicle.name}",
            body=f"{description}. Location: {location or 'not given'}.",
            entity_type=incident.__tablename__,
            entity_id=incident.id,
        )
        for role in (UserRole.OWNER, UserRole.OFFICER)
    )
    db.flush()
    return incident


def confirm_breakdown(
    db: Session, actor: User, incident_id: UUID, reservation_ids: list[UUID]
) -> int:
    """Tell the chosen learners what their booking says now."""
    incident = db.get(BreakdownIncident, incident_id)
    if incident is None:
        raise AppException(404, "Breakdown not found.")
    rows = db.execute(
        select(Lesson.id, Learner, Reservation, Vehicle.name)
        .join(Learner, Learner.id == Lesson.learner_id)
        .join(Reservation, Reservation.id == Lesson.reservation_id)
        .join(Vehicle, Vehicle.id == Reservation.vehicle_id)
        .where(
            Reservation.id.in_(reservation_ids),
            Reservation.is_active,
            Reservation.start_at > datetime.now(UTC),
            Lesson.status == SessionStatus.BOOKED,
        )
    ).all()
    if len(rows) != len(set(reservation_ids)):
        raise AppException(409, "Every booking must be an upcoming, active lesson.")

    db.add(
        AuditEvent(
            actor_user_id=actor.id,
            action="breakdown.confirmed",
            entity_type="breakdown_incident",
            entity_id=incident.id,
            details={"reservation_ids": [str(value) for value in reservation_ids]},
        )
    )
    queued = 0
    for lesson_id, learner, reservation, vehicle in rows:
        start_utc = reservation.start_at.astimezone(UTC).isoformat()
        params = {
            "name": _param(learner.full_name),
            "start": slot_text(reservation.start_at),
        }
        template = "breakdown_delay"
        if reservation.vehicle_id != incident.vehicle_id:
            template = "breakdown_new_vehicle"
            params["vehicle"] = vehicle
        queued += bool(
            notify(
                db,
                learner,
                template,
                params,
                # One message per confirmed change: a new car or time sends again.
                f"breakdown:{incident.id}:{reservation.id}"
                f":{reservation.vehicle_id}:{start_utc}",
                lesson_id=lesson_id,
                start_at=start_utc,
            )
        )
    return queued


def _clock(value: datetime) -> str:
    return value.astimezone(SCHOOL_TIMEZONE).strftime("%I:%M %p")


def report_impact(
    db: Session, vehicle_id: UUID, g_force: float, now: datetime | None = None
) -> ImpactAlert:
    """Stage 1: alert the office only. The family hears nothing until review_impact()."""
    now = now or datetime.now(UTC)
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise AppException(404, "Vehicle not found.")
    reservation = db.scalar(on_duty(now).where(Reservation.vehicle_id == vehicle_id))
    if reservation is None:
        raise AppException(409, "This vehicle is not on duty.")
    ping = last_ping(db, reservation.id)
    alert = ImpactAlert(
        vehicle_id=vehicle.id,
        reservation_id=reservation.id,
        occurred_at=now,
        g_force=g_force,
        latitude=ping.latitude if ping else None,
        longitude=ping.longitude if ping else None,
        is_simulated=True,
    )
    db.add(alert)
    db.flush()
    for user in _active_staff(db):
        notify(
            db,
            user,
            "impact_staff",
            {
                "vehicle": vehicle.name,
                "time": _clock(now),
                "force": f"{g_force:g}",
                "location": f"{ping.latitude}, {ping.longitude}" if ping else "unknown",
            },
            f"impact:{alert.id}:{user.id}",
        )
    return alert


def review_impact(
    db: Session, user: User, alert_id: UUID, outcome: ImpactOutcome
) -> int:
    """Stage 2: tell the family, if the instructor in the vehicle confirms it."""
    alert = db.get(ImpactAlert, alert_id, with_for_update=True)
    reservation = db.get_one(Reservation, alert.reservation_id) if alert else None
    if (
        reservation is None
        or db.get_one(Instructor, reservation.instructor_id).user_id != user.id
    ):
        raise AppException(404, "Alert not found.")
    if alert.outcome is not None:
        raise AppException(409, f"This alert is already marked {alert.outcome}.")
    alert.outcome = outcome
    alert.reviewed_at = datetime.now(UTC)
    alert.reviewed_by_user_id = user.id
    db.add(
        AuditEvent(
            actor_user_id=user.id,
            action="impact.reviewed",
            entity_type="impact_alert",
            entity_id=alert.id,
            details={"outcome": outcome, "is_simulated": alert.is_simulated},
        )
    )
    db.flush()
    if outcome != ImpactOutcome.CONFIRMED:
        return 0

    # An RTO duty can carry several candidates.
    aboard = (
        select(Lesson.learner_id)
        .where(Lesson.reservation_id == reservation.id)
        .union(
            select(Enrollment.learner_id)
            .join(RtoCase, RtoCase.enrollment_id == Enrollment.id)
            .where(RtoCase.rto_duty_reservation_id == reservation.id)
        )
    )
    family = db.execute(
        select(User, Learner)
        .join(ParentLearnerLink, ParentLearnerLink.parent_user_id == User.id)
        .join(Learner, Learner.id == ParentLearnerLink.learner_id)
        .where(
            Learner.id.in_(aboard),
            ParentLearnerLink.consent_granted_by_learner,
            ParentLearnerLink.revoked_at.is_(None),
            User.is_active,
        )
    ).all()
    vehicle = db.get_one(Vehicle, alert.vehicle_id)
    for parent, learner in family:
        notify(
            db,
            parent,
            "impact_family",
            {
                "name": _param(parent.full_name),
                "vehicle": vehicle.name,
                "time": _clock(alert.occurred_at),
                "learner": _param(learner.full_name),
            },
            f"impact:{alert.id}:{learner.id}:{parent.id}",
        )
    return len(family)
