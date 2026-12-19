from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session, aliased

from app.core.config import settings
from app.core.exceptions import AppException
from app.models import (
    AuditEvent,
    Enrollment,
    FuelLog,
    Instructor,
    InstructorTimeEntry,
    Invoice,
    Learner,
    Lesson,
    LessonProof,
    Package,
    Payment,
    PaymentAdjustment,
    PaymentLink,
    PayrollRun,
    Reservation,
    RtoCase,
    User,
    Vehicle,
    VehicleMaintenanceLog,
)
from app.models.finance import PayrollStatus
from app.models.scheduling import ReservationType, VehicleStatus
from app.models.training import ProofPhase, RtoStatus, SessionStatus
from app.schemas.billing import AdjustmentOut, InvoiceOut, PaymentOut
from app.schemas.finance import (
    FinancialAnalyticsOut,
    OperationalAnalyticsOut,
    PayrollLineOut,
    PayrollPeriodOut,
    ReconciliationItem,
    ReceiptOut,
)

MONEY = Decimal("0.01")
SCHOOL_TZ = ZoneInfo(settings.school_timezone)


def local_date_bounds(start: date, end: date) -> tuple[datetime, datetime]:
    if end < start:
        raise AppException(422, "end_date must not precede start_date.")
    if (end - start).days > 365:
        raise AppException(422, "Date range cannot exceed 366 days.")
    lower = datetime.combine(start, time.min, SCHOOL_TZ).astimezone(UTC)
    upper = datetime.combine(end + timedelta(days=1), time.min, SCHOOL_TZ).astimezone(
        UTC
    )
    return lower, upper


def _payment_out(db: Session, payment: Payment) -> PaymentOut:
    response = PaymentOut.model_validate(payment)
    adjustments = db.scalars(
        select(PaymentAdjustment)
        .where(PaymentAdjustment.adjusts_payment_id == payment.id)
        .order_by(PaymentAdjustment.created_at)
    ).all()
    response.adjustments = [
        AdjustmentOut.model_validate(adjustment) for adjustment in adjustments
    ]
    return response


def receipt_for_payment(db: Session, payment: Payment) -> ReceiptOut:
    learner = db.scalar(
        select(Learner)
        .join(Enrollment, Enrollment.learner_id == Learner.id)
        .where(Enrollment.id == payment.enrollment_id)
    )
    if learner is None:
        raise AppException(404, "Payment not found.")
    response = _payment_out(db, payment)
    return ReceiptOut(
        receipt_number=f"FG-R-{payment.id}",
        payment_id=payment.id,
        enrollment_id=payment.enrollment_id,
        learner_id=learner.id,
        learner_name=learner.full_name,
        amount=payment.amount,
        method=payment.method,
        reference=payment.reference,
        paid_at=payment.paid_at,
        adjustments=response.adjustments,
    )


def payment_page(
    db: Session,
    *,
    start: datetime | None,
    end: datetime | None,
    learner_id: UUID | None,
    enrollment_id: UUID | None,
    method: Any,
    offset: int,
    limit: int,
) -> tuple[list[PaymentOut], int]:
    filters = []
    if start is not None:
        filters.append(Payment.paid_at >= start)
    if end is not None:
        filters.append(Payment.paid_at < end)
    if learner_id is not None:
        filters.append(
            Payment.enrollment_id.in_(
                select(Enrollment.id).where(Enrollment.learner_id == learner_id)
            )
        )
    if enrollment_id is not None:
        filters.append(Payment.enrollment_id == enrollment_id)
    if method is not None:
        filters.append(Payment.method == method)
    total = db.scalar(select(func.count()).select_from(Payment).where(*filters)) or 0
    rows = db.scalars(
        select(Payment)
        .where(*filters)
        .order_by(Payment.paid_at.desc(), Payment.id)
        .offset(offset)
        .limit(limit)
    ).all()
    return [_payment_out(db, row) for row in rows], total


def invoice_page(
    db: Session,
    *,
    start: datetime | None,
    end: datetime | None,
    learner_id: UUID | None,
    enrollment_id: UUID | None,
    offset: int,
    limit: int,
) -> tuple[list[InvoiceOut], int]:
    filters = []
    if start is not None:
        filters.append(Invoice.issued_at >= start)
    if end is not None:
        filters.append(Invoice.issued_at < end)
    if learner_id is not None:
        filters.append(
            Invoice.enrollment_id.in_(
                select(Enrollment.id).where(Enrollment.learner_id == learner_id)
            )
        )
    if enrollment_id is not None:
        filters.append(Invoice.enrollment_id == enrollment_id)
    total = db.scalar(select(func.count()).select_from(Invoice).where(*filters)) or 0
    rows = db.scalars(
        select(Invoice)
        .where(*filters)
        .order_by(Invoice.issued_at.desc(), Invoice.id)
        .offset(offset)
        .limit(limit)
    ).all()
    return [
        InvoiceOut.model_validate(
            {
                **vars(invoice),
                "total_amount": invoice.school_fee_amount
                + invoice.gst_amount
                + invoice.govt_licence_fee_amount,
            }
        )
        for invoice in rows
    ], total


def payroll_lines(db: Session, run_id: UUID) -> list[PayrollLineOut]:
    rows = db.execute(
        select(
            Instructor.id,
            User.full_name,
            InstructorTimeEntry.started_at,
            InstructorTimeEntry.ended_at,
            InstructorTimeEntry.hourly_rate,
        )
        .join(User, User.id == Instructor.user_id)
        .join(InstructorTimeEntry, InstructorTimeEntry.instructor_id == Instructor.id)
        .where(InstructorTimeEntry.payroll_run_id == run_id)
        .order_by(User.full_name, InstructorTimeEntry.started_at)
    ).all()
    grouped: dict[UUID, dict[str, Any]] = {}
    for instructor_id, name, started_at, ended_at, rate in rows:
        item = grouped.setdefault(
            instructor_id,
            {
                "name": name,
                "sessions": 0,
                "hours": Decimal("0"),
                "compensation": Decimal("0.00"),
            },
        )
        hours = Decimal(str((ended_at - started_at).total_seconds())) / Decimal(3600)
        item["sessions"] += 1
        item["hours"] += hours
        item["compensation"] += (
            hours * Decimal(rate)
        ).quantize(MONEY, rounding=ROUND_HALF_UP)
    return [
        PayrollLineOut(
            instructor_id=instructor_id,
            instructor_name=item["name"],
            completed_sessions=item["sessions"],
            teaching_hours=item["hours"].quantize(Decimal("0.01")),
            compensation=item["compensation"],
        )
        for instructor_id, item in grouped.items()
    ]


def payroll_out(db: Session, run: PayrollRun) -> PayrollPeriodOut:
    lines = payroll_lines(db, run.id)
    return PayrollPeriodOut(
        id=run.id,
        period_start=run.period_start,
        period_end=run.period_end,
        status=run.status,
        approved_by_user_id=run.approved_by_user_id,
        approved_at=run.approved_at,
        lines=lines,
        total_compensation=sum(
            (line.compensation for line in lines), Decimal("0.00")
        ),
    )


def generate_payroll(db: Session, run: PayrollRun) -> int:
    if run.status != PayrollStatus.DRAFT:
        raise AppException(409, "Only draft payroll periods can be generated.")
    lower, upper = local_date_bounds(run.period_start, run.period_end)
    start_proof = aliased(LessonProof)
    end_proof = aliased(LessonProof)
    completed = db.execute(
        select(
            Lesson,
            Reservation,
            Instructor,
            start_proof.verified_at,
            end_proof.verified_at,
        )
        .join(Reservation, Reservation.id == Lesson.reservation_id)
        .join(Instructor, Instructor.id == Reservation.instructor_id)
        .join(
            start_proof,
            (start_proof.lesson_id == Lesson.id)
            & (start_proof.phase == ProofPhase.START)
            & start_proof.verified_at.is_not(None),
        )
        .join(
            end_proof,
            (end_proof.lesson_id == Lesson.id)
            & (end_proof.phase == ProofPhase.END)
            & end_proof.verified_at.is_not(None),
        )
        .where(
            Lesson.status == SessionStatus.COMPLETED,
            Reservation.reservation_type == ReservationType.LESSON,
            start_proof.verified_at >= lower,
            start_proof.verified_at < upper,
            end_proof.verified_at > start_proof.verified_at,
            ~select(InstructorTimeEntry.id)
            .where(InstructorTimeEntry.reservation_id == Reservation.id)
            .exists(),
        )
        .with_for_update(of=Lesson)
    ).all()
    created = 0
    for _, reservation, instructor, started_at, ended_at in completed:
        db.add(
            InstructorTimeEntry(
                instructor_id=instructor.id,
                reservation_id=reservation.id,
                payroll_run_id=run.id,
                started_at=started_at,
                ended_at=ended_at,
                hourly_rate=instructor.hourly_rate,
            )
        )
        created += 1
    db.flush()
    return created


def _money(db: Session, statement: Any) -> Decimal:
    return Decimal(db.scalar(statement) or 0).quantize(MONEY, rounding=ROUND_HALF_UP)


def current_enrollment_balance(db: Session, enrollment: Enrollment) -> Decimal:
    invoices = db.scalars(
        select(Invoice).where(Invoice.enrollment_id == enrollment.id)
    ).all()
    if invoices:
        payable = sum(
            (
                invoice.school_fee_amount
                + invoice.gst_amount
                + invoice.govt_licence_fee_amount
                for invoice in invoices
            ),
            Decimal("0.00"),
        )
    else:
        payable = enrollment.agreed_price
    payments = db.scalars(
        select(Payment).where(Payment.enrollment_id == enrollment.id)
    ).all()
    received = sum(
        (
            payment.amount
            + Decimal(
                db.scalar(
                    select(func.coalesce(func.sum(PaymentAdjustment.amount), 0)).where(
                        PaymentAdjustment.adjusts_payment_id == payment.id
                    )
                )
                or 0
            )
            for payment in payments
        ),
        Decimal("0.00"),
    )
    return (payable - received).quantize(MONEY)


def financial_analytics(
    db: Session,
    start_date: date,
    end_date: date,
    grouping: Literal["day", "week", "month"],
) -> FinancialAnalyticsOut:
    start, end = local_date_bounds(start_date, end_date)
    invoice_filter = (Invoice.issued_at >= start, Invoice.issued_at < end)
    payment_filter = (Payment.paid_at >= start, Payment.paid_at < end)
    adjustment_filter = (PaymentAdjustment.created_at >= start, PaymentAdjustment.created_at < end)

    school = _money(db, select(func.coalesce(func.sum(Invoice.school_fee_amount), 0)).where(*invoice_filter))
    gst = _money(db, select(func.coalesce(func.sum(Invoice.gst_amount), 0)).where(*invoice_filter))
    govt = _money(db, select(func.coalesce(func.sum(Invoice.govt_licence_fee_amount), 0)).where(*invoice_filter))
    invoiced = school + gst + govt
    gross = _money(db, select(func.coalesce(func.sum(Payment.amount), 0)).where(*payment_filter))
    adjustment_total = _money(
        db,
        select(func.coalesce(func.sum(PaymentAdjustment.amount), 0)).where(*adjustment_filter),
    )
    payroll = _money(
        db,
        select(
            func.coalesce(
                func.sum(
                    (func.extract("epoch", InstructorTimeEntry.ended_at - InstructorTimeEntry.started_at) / 3600)
                    * InstructorTimeEntry.hourly_rate
                ),
                0,
            )
        )
        .join(PayrollRun, PayrollRun.id == InstructorTimeEntry.payroll_run_id)
        .where(
            PayrollRun.status.in_([PayrollStatus.APPROVED, PayrollStatus.PAID]),
            PayrollRun.period_start <= end_date,
            PayrollRun.period_end >= start_date,
        ),
    )
    as_of = datetime.combine(end_date + timedelta(days=1), time.min, SCHOOL_TZ).astimezone(UTC)
    invoice_due = (
        select(
            Invoice.enrollment_id.label("enrollment_id"),
            func.sum(
                Invoice.school_fee_amount + Invoice.gst_amount + Invoice.govt_licence_fee_amount
            ).label("invoiced"),
        )
        .where(Invoice.issued_at < as_of)
        .group_by(Invoice.enrollment_id)
        .subquery()
    )
    payments_net = (
        select(
            Payment.enrollment_id.label("enrollment_id"),
            func.sum(
                Payment.amount
                + func.coalesce(
                    select(func.sum(PaymentAdjustment.amount))
                    .where(
                        PaymentAdjustment.adjusts_payment_id == Payment.id,
                        PaymentAdjustment.created_at < as_of,
                    )
                    .scalar_subquery(),
                    0,
                )
            ).label("received"),
        )
        .where(Payment.paid_at < as_of)
        .group_by(Payment.enrollment_id)
        .subquery()
    )
    balances = db.execute(
        select(invoice_due.c.invoiced, func.coalesce(payments_net.c.received, 0))
        .outerjoin(payments_net, payments_net.c.enrollment_id == invoice_due.c.enrollment_id)
    ).all()
    outstanding = sum(
        (
            max(Decimal(amount or 0) - Decimal(received or 0), Decimal("0"))
            for amount, received in balances
        ),
        Decimal("0.00"),
    ).quantize(MONEY)

    local_paid_at = func.timezone(settings.school_timezone, Payment.paid_at)
    period = func.date_trunc(grouping, local_paid_at).label("period")
    trend_rows = db.execute(
        select(period, func.sum(Payment.amount))
        .where(*payment_filter)
        .group_by(period)
        .order_by(period)
    ).all()
    trend = [
        {"period": bucket.isoformat(), "amount": Decimal(amount).quantize(MONEY)}
        for bucket, amount in trend_rows
    ]
    method_rows = db.execute(
        select(Payment.method, func.sum(Payment.amount))
        .where(*payment_filter)
        .group_by(Payment.method)
    ).all()
    methods = {
        method.value: Decimal(amount).quantize(MONEY) for method, amount in method_rows
    }
    package_rows = db.execute(
        select(Package.id, Package.name, func.sum(Payment.amount))
        .join(Enrollment, Enrollment.package_id == Package.id)
        .join(Payment, Payment.enrollment_id == Enrollment.id)
        .where(*payment_filter)
        .group_by(Package.id, Package.name)
        .order_by(Package.name)
    ).all()
    packages = [
        {
            "package_id": str(package_id),
            "package_name": name,
            "collected": Decimal(amount).quantize(MONEY),
        }
        for package_id, name, amount in package_rows
    ]
    refunds = -adjustment_total
    return FinancialAnalyticsOut(
        start_date=start_date,
        end_date=end_date,
        grouping=grouping,
        invoiced_total=invoiced,
        school_fee_invoiced=school,
        gst_invoiced=gst,
        government_fee_invoiced=govt,
        gross_collections=gross,
        refund_adjustments=refunds,
        net_collections=(gross + adjustment_total).quantize(MONEY),
        outstanding_receivables_as_of_end_date=outstanding,
        approved_payroll_liability=payroll,
        payment_method_totals=methods,
        revenue_trend=trend,
        package_collections=packages,
        unavailable_metrics=[
            "operating_expenses",
            "net_cash_flow",
            "branch_wise_revenue",
            "overdue_invoices",
            "package_fee_snapshot_revenue",
        ],
    )


def operational_analytics(
    db: Session, start_date: date, end_date: date
) -> OperationalAnalyticsOut:
    start, end = local_date_bounds(start_date, end_date)
    lesson_rows = db.execute(
        select(Lesson.status, func.count(), func.sum(
            func.extract("epoch", Reservation.end_at - Reservation.start_at) / 3600
        ))
        .join(Reservation, Reservation.id == Lesson.reservation_id)
        .where(Reservation.start_at >= start, Reservation.start_at < end)
        .group_by(Lesson.status)
    ).all()
    lesson_stats = {
        status: (int(count), Decimal(hours or 0))
        for status, count, hours in lesson_rows
    }
    completed = lesson_stats.get(SessionStatus.COMPLETED, (0, Decimal("0")))
    cancelled = lesson_stats.get(SessionStatus.CANCELLED, (0, Decimal("0")))
    booked = lesson_stats.get(SessionStatus.BOOKED, (0, Decimal("0")))
    instructor_count = db.scalar(select(func.count()).select_from(Instructor)) or 0
    active_instructors = db.scalar(
        select(func.count())
        .select_from(Instructor)
        .join(User, User.id == Instructor.user_id)
        .where(User.is_active)
    ) or 0
    active_vehicles = db.scalar(
        select(func.count()).select_from(Vehicle).where(Vehicle.status == VehicleStatus.ACTIVE)
    ) or 0
    fuel = _money(db, select(func.coalesce(func.sum(FuelLog.cost), 0)).where(FuelLog.filled_at >= start, FuelLog.filled_at < end))
    maintenance = _money(
        db,
        select(func.coalesce(func.sum(VehicleMaintenanceLog.cost), 0)).where(
            VehicleMaintenanceLog.service_date >= start_date,
            VehicleMaintenanceLog.service_date <= end_date,
        ),
    )
    downtime = db.scalar(
        select(
            func.coalesce(
                func.sum(func.extract("epoch", Reservation.end_at - Reservation.start_at) / 3600),
                0,
            )
        ).where(
            Reservation.reservation_type == ReservationType.MAINTENANCE,
            Reservation.start_at >= start,
            Reservation.start_at < end,
        )
    ) or 0
    rto_rows = db.execute(
        select(RtoCase.status, func.count())
        .where(RtoCase.updated_at >= start, RtoCase.updated_at < end)
        .group_by(RtoCase.status)
    ).all()
    rto = {status: count for status, count in rto_rows}
    passed = int(rto.get(RtoStatus.PASSED, 0))
    failed = int(rto.get(RtoStatus.FAILED, 0))
    test_count = passed + failed
    learner_status_counts = dict(
        db.execute(
            select(Learner.status, func.count())
            .group_by(Learner.status)
        ).all()
    )
    enrollments = db.scalar(
        select(func.count()).select_from(Enrollment).where(
            Enrollment.created_at >= start, Enrollment.created_at < end
        )
    ) or 0
    new_learners = db.scalar(
        select(func.count()).select_from(Learner).where(
            Learner.created_at >= start, Learner.created_at < end
        )
    ) or 0
    enrollment_cohort_counts = dict(
        db.execute(
            select(Enrollment.status, func.count()).where(
                Enrollment.created_at >= start,
                Enrollment.created_at < end,
            ).group_by(Enrollment.status)
        ).all()
    )
    cohort_total = sum(enrollment_cohort_counts.values())
    cohort_completed = int(enrollment_cohort_counts.get("COMPLETED", 0))
    rto_in_progress = sum(
        int(rto.get(status, 0))
        for status in (
            RtoStatus.DOCUMENTS_PENDING,
            RtoStatus.WAITING,
            RtoStatus.ELIGIBLE,
            RtoStatus.TEST_BOOKED,
        )
    )
    upcoming_tests = db.scalar(
        select(func.count())
        .select_from(RtoCase)
        .join(Reservation, Reservation.id == RtoCase.rto_duty_reservation_id)
        .where(
            RtoCase.status == RtoStatus.TEST_BOOKED,
            Reservation.start_at >= start,
            Reservation.start_at < end,
        )
    ) or 0
    assigned_learners = db.scalar(
        select(func.count(func.distinct(Lesson.learner_id)))
        .join(Reservation, Reservation.id == Lesson.reservation_id)
        .where(
            Reservation.start_at >= start,
            Reservation.start_at < end,
            Reservation.instructor_id.is_not(None),
        )
    ) or 0
    return OperationalAnalyticsOut(
        start_date=start_date,
        end_date=end_date,
        enrollment_metrics={
            "total_learners": sum(learner_status_counts.values()),
            "enrolled_learners": int(learner_status_counts.get("ENROLLED", 0)),
            "new_enrollments": int(enrollments),
            "new_learners": int(new_learners),
            "active_enrollments": int(
                db.scalar(
                    select(func.count()).select_from(Enrollment).where(
                        Enrollment.status == "ACTIVE"
                    )
                ) or 0
            ),
            "completed_enrollments": int(
                db.scalar(
                    select(func.count()).select_from(Enrollment).where(
                        Enrollment.status == "COMPLETED"
                    )
                ) or 0
            ),
            "completed_enrollments_in_cohort": cohort_completed,
            "enrollment_cohort_denominator": cohort_total,
            "completion_rate": (
                (Decimal(cohort_completed) / Decimal(cohort_total) * 100).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                if cohort_total
                else None
            ),
        },
        instructor_metrics={
            "total_instructors": int(instructor_count),
            "active_instructors": int(active_instructors),
            "assigned_learners": int(assigned_learners),
            "completed_lessons": completed[0],
            "scheduled_lessons": booked[0]
            + lesson_stats.get(SessionStatus.IN_PROGRESS, (0, Decimal("0")))[0],
            "teaching_hours": completed[1].quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            ),
            "utilization_rate": None,
        },
        fleet_metrics={
            "active_vehicles": int(active_vehicles),
            "maintenance_downtime_hours": Decimal(downtime).quantize(Decimal("0.01")),
            "fuel_expenditure": fuel,
            "maintenance_expenditure": maintenance,
            "cost_per_completed_session": (
                ((fuel + maintenance) / completed[0]).quantize(
                    MONEY, rounding=ROUND_HALF_UP
                )
                if completed[0]
                else None
            ),
        },
        scheduling_metrics={
            "completed_sessions": completed[0],
            "cancelled_sessions": cancelled[0],
            "scheduled_sessions": booked[0]
            + lesson_stats.get(SessionStatus.IN_PROGRESS, (0, Decimal("0")))[0],
            "rescheduled_sessions": None,
            "resource_utilization": None,
        },
        rto_metrics={
            "awaiting_processing": int(rto_in_progress),
            "upcoming_tests": int(upcoming_tests),
            "passed_tests": passed,
            "failed_tests": failed,
            "pass_rate": (
                (Decimal(passed) / Decimal(test_count) * 100).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                )
                if test_count
                else None
            ),
            "recorded_test_outcomes": test_count,
        },
        unavailable_metrics=[
            "enquiry_conversion_rate_historical_cohort",
            "instructor_utilization_due_to_missing_shift_windows",
            "rescheduled_session_count",
            "resource_utilization_due_to_missing_capacity_hours",
            "branch_level_metrics",
            "instructor_payroll_components_other_than_verified_completed_lessons",
        ],
    )


def reconciliation_page(
    db: Session, *, offset: int, limit: int
) -> tuple[list[ReconciliationItem], int]:
    total = db.scalar(select(func.count()).select_from(PaymentLink)) or 0
    links = db.scalars(
        select(PaymentLink)
        .order_by(PaymentLink.created_at.desc(), PaymentLink.id)
        .offset(offset)
        .limit(limit)
    ).all()
    result = []
    for link in links:
        audit = db.scalar(
            select(AuditEvent)
            .where(
                AuditEvent.action.in_(
                    ("payment.reconciled", "payment.reconciliation_exception")
                ),
                AuditEvent.details["payment_link_id"].astext == str(link.id),
            )
            .order_by(AuditEvent.created_at.desc())
        )
        if audit is None:
            result.append(
                ReconciliationItem(
                    payment_link_id=link.id,
                    provider=link.provider.value,
                    requested_amount=link.amount,
                    received_amount=None,
                    transaction_reference=None,
                    status="UNPAID",
                    created_at=link.created_at,
                )
            )
            continue
        received = Decimal(audit.details["received"])
        requested = Decimal(audit.details["requested"])
        exception = audit.action == "payment.reconciliation_exception"
        result.append(
            ReconciliationItem(
                payment_link_id=link.id,
                provider=link.provider.value,
                requested_amount=requested,
                received_amount=received,
                transaction_reference=str(audit.details.get("provider_txn_id", "")) or None,
                status=(
                    "OVER_BALANCE"
                    if exception
                    else ("MATCHED" if requested == received else "AMOUNT_MISMATCH")
                ),
                exception_reason=audit.details.get("reason"),
                created_at=link.created_at,
            )
        )
    return result, int(total)
