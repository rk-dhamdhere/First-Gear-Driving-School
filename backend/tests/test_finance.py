from calendar import monthrange
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.main import app
from app.models import InstructorTimeEntry, Lesson, LessonProof, Reservation, User
from app.models.identity import UserRole
from app.models.scheduling import ReservationType
from app.models.training import LessonType, ProofPhase, SessionStatus
from app.schemas.finance import PayrollPeriodCreate
from app.services.automation import SCHOOL_TIMEZONE
from tests.conftest import add_user, auth
from tests.test_reservations import API, Desk, add_instructor, desk  # noqa: F401


def test_finance_routes_are_in_openapi() -> None:
    paths = app.openapi()["paths"]
    assert "/api/v1/payments" in paths
    assert "/api/v1/payments/reconciliation" in paths
    assert "/api/v1/invoices/{invoice_id}" in paths
    assert "/api/v1/receipts/{receipt_id}" in paths
    assert "/api/v1/payroll/periods/{period_id}/generate" in paths
    assert "/api/v1/analytics/financial" in paths
    assert "/api/v1/analytics/dashboard" in paths


def test_payroll_periods_must_cover_a_full_calendar_month() -> None:
    month_end = date(2031, 2, monthrange(2031, 2)[1])
    assert PayrollPeriodCreate(
        period_start=date(2031, 2, 1),
        period_end=month_end,
    )
    try:
        PayrollPeriodCreate(
            period_start=date(2031, 2, 2),
            period_end=month_end,
        )
    except ValidationError:
        pass
    else:
        raise AssertionError("A partial month was accepted as a payroll period.")


def test_payroll_uses_completed_lesson_time_and_snapshotted_rate(
    desk: Desk, db: Session
) -> None:
    owner = add_user(db, UserRole.OWNER)
    start = datetime.combine(
        datetime.now(SCHOOL_TIMEZONE).date(),
        time(10),
        SCHOOL_TIMEZONE,
    ).astimezone(UTC)
    reservation = Reservation(
        reservation_type=ReservationType.LESSON,
        vehicle_id=desk.car.id,
        instructor_id=desk.instructor.id,
        start_at=start,
        end_at=start + timedelta(minutes=45),
    )
    db.add(reservation)
    db.flush()
    lesson = Lesson(
        reservation_id=reservation.id,
        learner_id=desk.learner.id,
        enrollment_id=desk.enrollment.id,
        lesson_type=LessonType.COURSE,
        status=SessionStatus.COMPLETED,
    )
    db.add(lesson)
    db.flush()
    for phase, verified_at in (
        (ProofPhase.START, start),
        (ProofPhase.END, start + timedelta(minutes=45)),
    ):
        db.add(
            LessonProof(
                lesson_id=lesson.id,
                phase=phase,
                code_hash="a" * 64,
                expires_at=verified_at + timedelta(minutes=5),
                verified_at=verified_at,
                verified_by_user_id=desk.instructor.user_id,
            )
        )
    db.commit()

    today = datetime.now(SCHOOL_TIMEZONE).date()
    period_start = today.replace(day=1)
    period_end = date(
        today.year, today.month, monthrange(today.year, today.month)[1]
    )
    response = desk.api.post(
        f"{API}/payroll/periods",
        json={
            "period_start": period_start.isoformat(),
            "period_end": period_end.isoformat(),
        },
        headers=auth(owner),
    )
    assert response.status_code == 201
    payroll_id = response.json()["id"]

    generated = desk.api.post(
        f"{API}/payroll/periods/{payroll_id}/generate",
        headers=auth(owner),
    )
    assert generated.status_code == 200
    assert generated.json()["generated_entries"] == 1
    assert Decimal(generated.json()["total_compensation"]) == Decimal("187.50")

    retried = desk.api.post(
        f"{API}/payroll/periods/{payroll_id}/generate",
        headers=auth(owner),
    )
    assert retried.status_code == 200
    assert retried.json()["generated_entries"] == 0
    assert Decimal(retried.json()["total_compensation"]) == Decimal("187.50")

    approved = desk.api.post(
        f"{API}/payroll/{payroll_id}/approve",
        headers=auth(owner),
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "APPROVED"

    # Instructors see their own approved pay, and never a colleague's.
    for instructor, hours in ((desk.instructor, 1), (add_instructor(db), 2)):
        db.add(
            InstructorTimeEntry(
                instructor_id=instructor.id,
                payroll_run_id=payroll_id,
                started_at=start,
                ended_at=start + timedelta(hours=hours),
                hourly_rate=100,
            )
        )
    db.commit()
    mine = desk.api.get(
        f"{API}/payroll/employees/{desk.instructor.id}",
        headers=auth(db.get_one(User, desk.instructor.user_id)),
    ).json()["periods"][0]["period"]
    assert [line["instructor_id"] for line in mine["lines"]] == [
        str(desk.instructor.id)
    ]
    assert Decimal(mine["total_compensation"]) == Decimal("287.50")


def test_dashboard_uses_null_for_zero_denominator(
    desk: Desk, db: Session
) -> None:
    owner = add_user(db, UserRole.OWNER)
    today = datetime.now(SCHOOL_TIMEZONE).date()
    response = desk.api.get(
        f"{API}/analytics/dashboard",
        params={"start_date": today.isoformat(), "end_date": today.isoformat()},
        headers=auth(owner),
    )
    assert response.status_code == 200
    assert response.json()["operational"]["rto_metrics"]["pass_rate"] is None

    financial = desk.api.get(
        f"{API}/analytics/financial",
        params={"start_date": today.isoformat(), "end_date": today.isoformat()},
        headers=auth(owner),
    )
    assert financial.status_code == 200
    assert financial.json()["gross_collections"] == "0.00"
