from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select, tuple_
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import STAFF, require_roles, visible_learners
from app.models import (
    Enrollment,
    Instructor,
    InstructorTimeEntry,
    Invoice,
    Learner,
    Payment,
    PaymentAdjustment,
    PayrollRun,
    User,
)
from app.models.finance import PayrollStatus, PaymentMethod
from app.models.identity import UserRole
from app.schemas.billing import PaymentOut
from app.schemas.finance import (
    DashboardAnalyticsOut,
    FinancialAnalyticsOut,
    InvoiceDetailOut,
    InvoicePage,
    PaymentPage,
    PayrollEmployeeOut,
    PayrollGenerateResult,
    PayrollPeriodCreate,
    PayrollPeriodOut,
    PayrollPeriodPage,
    ReceiptOut,
    ReconciliationPage,
)
from app.services.events import record
from app.services.finance import (
    _payment_out,
    financial_analytics,
    generate_payroll,
    invoice_page,
    local_date_bounds,
    operational_analytics,
    payment_page,
    payroll_out,
    receipt_for_payment,
    reconciliation_page,
)

router = APIRouter(tags=["finance"])


def _date_bounds(
    start_date: date | None, end_date: date | None
) -> tuple[datetime | None, datetime | None]:
    if (start_date is None) != (end_date is None):
        raise AppException(422, "start_date and end_date must be supplied together.")
    if start_date is None or end_date is None:
        return None, None
    return local_date_bounds(start_date, end_date)


def _invoice_detail(db: Session, invoice: Invoice) -> InvoiceDetailOut:
    total = (
        invoice.school_fee_amount
        + invoice.gst_amount
        + invoice.govt_licence_fee_amount
    )
    # Payments belong to the enrollment, so they settle its oldest invoice first.
    earlier = db.scalar(
        select(
            func.coalesce(
                func.sum(
                    Invoice.school_fee_amount
                    + Invoice.gst_amount
                    + Invoice.govt_licence_fee_amount
                ),
                0,
            )
        ).where(
            Invoice.enrollment_id == invoice.enrollment_id,
            tuple_(Invoice.issued_at, Invoice.invoice_number)
            < (invoice.issued_at, invoice.invoice_number),
        )
    )
    received = db.scalar(
        select(
            func.coalesce(
                func.sum(
                    Payment.amount
                    + func.coalesce(
                        select(func.sum(PaymentAdjustment.amount))
                        .where(PaymentAdjustment.adjusts_payment_id == Payment.id)
                        .scalar_subquery(),
                        0,
                    )
                ),
                0,
            )
        ).where(Payment.enrollment_id == invoice.enrollment_id)
    )
    amount_paid = min(max(received - earlier, Decimal("0.00")), total)
    return InvoiceDetailOut.model_validate(
        {
            **vars(invoice),
            "total_amount": total,
            "amount_paid": amount_paid,
            "balance_due": max(total - amount_paid, Decimal("0.00")),
        }
    )


@router.get("/payments", response_model=PaymentPage, summary="List recorded payments")
def list_payments(
    start_date: date | None = None,
    end_date: date | None = None,
    learner_id: UUID | None = None,
    enrollment_id: UUID | None = None,
    method: PaymentMethod | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    _: User = Depends(require_roles(*STAFF)),
    db: Session = Depends(get_db),
) -> PaymentPage:
    start, end = _date_bounds(start_date, end_date)
    if start is None and learner_id is None and enrollment_id is None:
        raise AppException(
            422, "Provide a date range, learner_id, or enrollment_id filter."
        )
    rows, total = payment_page(
        db,
        start=start,
        end=end,
        learner_id=learner_id,
        enrollment_id=enrollment_id,
        method=method,
        offset=offset,
        limit=limit,
    )
    return PaymentPage(items=rows, total=total, offset=offset, limit=limit)


@router.get(
    "/payments/reconciliation",
    response_model=ReconciliationPage,
    summary="Review registered gateway links against signed webhook records",
)
def get_reconciliation(
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    _: User = Depends(require_roles(*STAFF)),
    db: Session = Depends(get_db),
) -> ReconciliationPage:
    rows, total = reconciliation_page(db, offset=offset, limit=limit)
    return ReconciliationPage(items=rows, total=total, offset=offset, limit=limit)


@router.get(
    "/payments/{payment_id}",
    response_model=PaymentOut,
    summary="Retrieve an authorized payment",
)
def get_payment(
    payment_id: UUID,
    user: User = Depends(
        require_roles(
            UserRole.OWNER,
            UserRole.OFFICER,
            UserRole.LEARNER,
            UserRole.PARENT,
        )
    ),
    db: Session = Depends(get_db),
) -> PaymentOut:
    payment = db.get(Payment, payment_id)
    if payment is None:
        raise AppException(404, "Payment not found.")
    enrollment = db.get(Enrollment, payment.enrollment_id)
    allowed = db.scalar(
        visible_learners(user)
        .where(Learner.id == enrollment.learner_id)
        .with_only_columns(Learner.id)
    )
    if allowed is None:
        raise AppException(404, "Payment not found.")
    return _payment_out(db, payment)


@router.get("/invoices", response_model=InvoicePage, summary="List invoices")
def list_invoices(
    start_date: date | None = None,
    end_date: date | None = None,
    learner_id: UUID | None = None,
    enrollment_id: UUID | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    _: User = Depends(require_roles(*STAFF)),
    db: Session = Depends(get_db),
) -> InvoicePage:
    start, end = _date_bounds(start_date, end_date)
    if start is None and learner_id is None and enrollment_id is None:
        raise AppException(
            422, "Provide a date range, learner_id, or enrollment_id filter."
        )
    rows, total = invoice_page(
        db,
        start=start,
        end=end,
        learner_id=learner_id,
        enrollment_id=enrollment_id,
        offset=offset,
        limit=limit,
    )
    return InvoicePage(items=rows, total=total, offset=offset, limit=limit)


@router.get("/invoices/{invoice_id}", response_model=InvoiceDetailOut)
def get_invoice(
    invoice_id: UUID,
    user: User = Depends(
        require_roles(
            UserRole.OWNER,
            UserRole.OFFICER,
            UserRole.LEARNER,
            UserRole.PARENT,
        )
    ),
    db: Session = Depends(get_db),
) -> InvoiceDetailOut:
    invoice = db.get(Invoice, invoice_id)
    if invoice is None:
        raise AppException(404, "Invoice not found.")
    enrollment = db.get(Enrollment, invoice.enrollment_id)
    allowed = db.scalar(
        visible_learners(user)
        .where(Learner.id == enrollment.learner_id)
        .with_only_columns(Learner.id)
    )
    if allowed is None:
        raise AppException(404, "Invoice not found.")
    return _invoice_detail(db, invoice)


@router.get("/receipts/{receipt_id}", response_model=ReceiptOut)
def get_receipt(
    receipt_id: UUID,
    user: User = Depends(
        require_roles(
            UserRole.OWNER,
            UserRole.OFFICER,
            UserRole.LEARNER,
            UserRole.PARENT,
        )
    ),
    db: Session = Depends(get_db),
) -> ReceiptOut:
    payment = db.get(Payment, receipt_id)
    if payment is None:
        raise AppException(404, "Receipt not found.")
    enrollment = db.get(Enrollment, payment.enrollment_id)
    allowed = db.scalar(
        visible_learners(user)
        .where(Learner.id == enrollment.learner_id)
        .with_only_columns(Learner.id)
    )
    if allowed is None:
        raise AppException(404, "Receipt not found.")
    return receipt_for_payment(db, payment)


@router.post(
    "/payroll/periods",
    response_model=PayrollPeriodOut,
    status_code=201,
    summary="Create a monthly draft payroll period",
)
def create_payroll_period(
    body: PayrollPeriodCreate,
    user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
) -> PayrollPeriodOut:
    db.execute(
        select(func.pg_advisory_xact_lock(
            func.hashtext(f"payroll:{body.period_start}:{body.period_end}")
        ))
    )
    existing = db.scalar(
        select(PayrollRun).where(
            PayrollRun.period_start == body.period_start,
            PayrollRun.period_end == body.period_end,
        )
    )
    if existing is not None:
        raise AppException(409, "A payroll run already exists for this period.")
    run = PayrollRun(**body.model_dump())
    db.add(run)
    db.flush()
    record(
        db,
        user,
        "payroll.period_created",
        run,
        {"period_start": str(run.period_start), "period_end": str(run.period_end)},
    )
    db.commit()
    db.refresh(run)
    return payroll_out(db, run)


@router.get("/payroll/periods", response_model=PayrollPeriodPage)
def list_payroll_periods(
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    _: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
) -> PayrollPeriodPage:
    total = db.scalar(select(func.count()).select_from(PayrollRun)) or 0
    runs = db.scalars(
        select(PayrollRun)
        .order_by(PayrollRun.period_start.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return PayrollPeriodPage(
        items=[payroll_out(db, run) for run in runs],
        total=total,
        offset=offset,
        limit=limit,
    )


@router.get("/payroll/periods/{period_id}", response_model=PayrollPeriodOut)
def get_payroll_period(
    period_id: UUID,
    _: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
) -> PayrollPeriodOut:
    run = db.get(PayrollRun, period_id)
    if run is None:
        raise AppException(404, "Payroll period not found.")
    return payroll_out(db, run)


@router.post(
    "/payroll/periods/{period_id}/generate",
    response_model=PayrollGenerateResult,
)
def generate_payroll_period(
    period_id: UUID,
    user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
) -> PayrollGenerateResult:
    run = db.scalar(
        select(PayrollRun).where(PayrollRun.id == period_id).with_for_update()
    )
    if run is None:
        raise AppException(404, "Payroll period not found.")
    created = generate_payroll(db, run)
    details = payroll_out(db, run)
    record(
        db,
        user,
        "payroll.generated",
        run,
        {
            "entry_count": created,
            "total_compensation": str(details.total_compensation),
        },
    )
    db.commit()
    return PayrollGenerateResult(
        payroll_run_id=run.id,
        status=run.status,
        generated_entries=created,
        total_compensation=details.total_compensation,
    )


@router.post("/payroll/{payroll_id}/approve", response_model=PayrollPeriodOut)
def approve_payroll(
    payroll_id: UUID,
    user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
) -> PayrollPeriodOut:
    run = db.scalar(
        select(PayrollRun).where(PayrollRun.id == payroll_id).with_for_update()
    )
    if run is None:
        raise AppException(404, "Payroll period not found.")
    if run.status != PayrollStatus.DRAFT:
        raise AppException(409, "Only draft payroll can be approved.")
    run.status = PayrollStatus.APPROVED
    run.approved_by_user_id = user.id
    run.approved_at = datetime.now(UTC)
    record(
        db,
        user,
        "payroll.approved",
        run,
        {"total_compensation": str(payroll_out(db, run).total_compensation)},
    )
    db.commit()
    db.refresh(run)
    return payroll_out(db, run)


@router.get("/payroll/employees/{employee_id}", response_model=PayrollEmployeeOut)
def get_employee_payroll(
    employee_id: UUID,
    user: User = Depends(
        require_roles(UserRole.OWNER, UserRole.INSTRUCTOR)
    ),
    db: Session = Depends(get_db),
) -> PayrollEmployeeOut:
    instructor = db.get(Instructor, employee_id)
    if instructor is None:
        raise AppException(404, "Instructor not found.")
    if user.role == UserRole.INSTRUCTOR and instructor.user_id != user.id:
        raise AppException(404, "Instructor not found.")
    query = select(PayrollRun).join(
        InstructorTimeEntry,
        InstructorTimeEntry.payroll_run_id == PayrollRun.id,
    ).where(InstructorTimeEntry.instructor_id == employee_id)
    if user.role == UserRole.INSTRUCTOR:
        query = query.where(PayrollRun.status.in_([PayrollStatus.APPROVED, PayrollStatus.PAID]))
    runs = db.scalars(query.order_by(PayrollRun.period_start.desc())).unique().all()
    periods = []
    for run in runs:
        period = payroll_out(db, run)
        if user.role == UserRole.INSTRUCTOR:
            # Never show colleagues' pay.
            period.lines = [l for l in period.lines if l.instructor_id == employee_id]
            period.total_compensation = sum(l.compensation for l in period.lines)
        periods.append(
            {
                "period": period,
                "instructor_line": next(
                    (line for line in period.lines if line.instructor_id == employee_id),
                    None,
                ),
            }
        )
    return PayrollEmployeeOut(instructor_id=employee_id, periods=periods)


@router.get("/analytics/financial", response_model=FinancialAnalyticsOut)
def get_financial_analytics(
    start_date: date,
    end_date: date,
    grouping: Literal["day", "week", "month"] = Query(default="month"),
    _: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
) -> FinancialAnalyticsOut:
    return financial_analytics(db, start_date, end_date, grouping)


@router.get("/analytics/dashboard", response_model=DashboardAnalyticsOut)
def get_dashboard_analytics(
    start_date: date,
    end_date: date,
    grouping: Literal["day", "week", "month"] = Query(default="month"),
    _: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
) -> DashboardAnalyticsOut:
    return DashboardAnalyticsOut(
        financial=financial_analytics(db, start_date, end_date, grouping),
        operational=operational_analytics(db, start_date, end_date),
    )
