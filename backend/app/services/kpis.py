"""Owner KPIs. One function works out every period, so the periods always agree."""

import csv
from datetime import date, datetime
from decimal import Decimal
from io import StringIO
from typing import Any

from fpdf import FPDF
from sqlalchemy import ColumnElement, Uuid, case, func, select
from sqlalchemy.orm import Session

from app.models import (
    AuditEvent,
    Enrollment,
    Invoice,
    Learner,
    Package,
    Payment,
    PaymentAdjustment,
    Reservation,
    RtoCase,
    Vehicle,
)
from app.models.finance import InvoiceKind
from app.models.onboarding import EnrollmentStatus, LearnerStatus
from app.models.scheduling import VehicleStatus
from app.schemas.kpis import (
    CourseIncome,
    KpiReport,
    Money,
    Rate,
    Revenue,
    VehicleCost,
)
from app.services.fleet_health import cost_per_km, day_bounds, running_costs

ZERO = Decimal("0.00")


def _courses(db: Session, start_at: datetime, end_at: datetime) -> list[CourseIncome]:
    def per_package(rows: Any, at: Any) -> dict[Any, Any]:
        rows = rows.where(at >= start_at, at < end_at).group_by(Enrollment.package_id)
        return {package_id: sums for package_id, *sums in db.execute(rows)}

    paid = per_package(
        select(Enrollment.package_id, func.sum(Payment.amount)).join(
            Payment, Payment.enrollment_id == Enrollment.id
        ),
        Payment.paid_at,
    )
    adjusted = per_package(
        select(Enrollment.package_id, func.sum(PaymentAdjustment.amount))
        .join(Payment, Payment.enrollment_id == Enrollment.id)
        .join(PaymentAdjustment, PaymentAdjustment.adjusts_payment_id == Payment.id),
        PaymentAdjustment.created_at,
    )
    invoiced = per_package(
        select(
            Enrollment.package_id,
            func.sum(Invoice.school_fee_amount),
            func.sum(Invoice.gst_amount),
            func.sum(Invoice.govt_licence_fee_amount),
        ).join(Invoice, Invoice.enrollment_id == Enrollment.id),
        Invoice.issued_at,
    )
    courses = []
    for package in db.scalars(select(Package).order_by(Package.name)):
        (collected,) = paid.get(package.id, (ZERO,))
        (adjustment,) = adjusted.get(package.id, (ZERO,))
        school, gst, government = invoiced.get(package.id, (ZERO, ZERO, ZERO))
        courses.append(
            CourseIncome(
                package_id=package.id,
                name=package.name,
                collected=collected,
                refunded=ZERO - adjustment,
                net_collected=collected + adjustment,
                school_fees_invoiced=school,
                gst_invoiced=gst,
                government_fees_invoiced=government,
            )
        )
    return courses


def enrollment_balance(end_at: datetime | None = None) -> ColumnElement[Decimal]:
    """What one enrollment still owes: the only definition, for bills and KPIs."""

    def total(amount: Any, at: Any, *where: Any, join: Any = None) -> Any:
        rows = select(func.coalesce(func.sum(amount), 0)).where(*where)
        if join is not None:
            rows = rows.join(*join)
        if end_at is not None:
            rows = rows.where(at < end_at)
        return rows.correlate(Enrollment).scalar_subquery()

    def invoiced(amount: Any, kind: InvoiceKind) -> Any:
        return total(
            amount,
            Invoice.issued_at,
            Invoice.enrollment_id == Enrollment.id,
            Invoice.kind == kind,
        )

    school = Invoice.school_fee_amount + Invoice.gst_amount
    government = Invoice.govt_licence_fee_amount
    course = invoiced(school, InvoiceKind.COURSE)
    licence = invoiced(government, InvoiceKind.COURSE)
    extras = invoiced(school + government, InvoiceKind.EXTRA)
    paid = total(
        Payment.amount, Payment.paid_at, Payment.enrollment_id == Enrollment.id
    )
    adjusted = total(
        PaymentAdjustment.amount,
        PaymentAdjustment.created_at,
        Payment.enrollment_id == Enrollment.id,
        join=(Payment, Payment.id == PaymentAdjustment.adjusts_payment_id),
    )
    # Invoices can cover part of the course, so the agreed price stays payable. GST can
    # take them past it. Extras always come on top.
    agreed = Enrollment.agreed_price
    payable = case(
        (Enrollment.includes_govt_fee, func.greatest(agreed, course + licence)),
        else_=func.greatest(agreed, course) + licence,
    )
    # shortcut: uses today's status, so past reports change when an enrollment is
    # cancelled. Store a cancellation time if they must stay fixed.
    return case(
        # No more lessons to pay for: only what was invoiced counts. Money already paid
        # must not hide what the learner owes on another enrollment.
        (
            Enrollment.status == EnrollmentStatus.CANCELLED,
            func.greatest(course + licence + extras - paid - adjusted, 0),
        ),
        else_=payable + extras - paid - adjusted,
    )


def outstanding_dues(db: Session, end_at: datetime) -> Decimal:
    """Per learner, like their bill, so one learner's advance hides no other's debt."""
    balances = (
        select(Enrollment.learner_id, enrollment_balance(end_at).label("balance"))
        .where(Enrollment.created_at < end_at)
        .subquery()
    )
    due = func.sum(balances.c.balance)
    owed = (
        select(due.label("due")).group_by(balances.c.learner_id).having(due > 0)
    ).subquery()
    return db.scalar(select(func.sum(owed.c.due))) or ZERO


def _rate(numerator: int, denominator: int) -> Rate:
    percent = (
        round(Decimal(100 * numerator) / denominator, 1) if denominator else None
    )
    return Rate(numerator=numerator, denominator=denominator, percent=percent)


def _first_try_pass_rate(db: Session, start_at: datetime, end_at: datetime) -> Rate:
    # A case only points to its latest test; the audit rows keep every result.
    first = (
        select(
            Reservation.start_at,
            AuditEvent.details["passed"].as_boolean().label("passed"),
        )
        .select_from(AuditEvent)
        .join(RtoCase, RtoCase.id == AuditEvent.entity_id)
        .join(Enrollment, Enrollment.id == RtoCase.enrollment_id)
        .join(
            Reservation,
            Reservation.id == AuditEvent.details["reservation_id"].astext.cast(Uuid),
        )
        .where(AuditEvent.action == "rto_case.result_recorded")
        .distinct(Enrollment.learner_id)
        .order_by(Enrollment.learner_id, Reservation.start_at)
        .subquery()
    )
    passed, tested = db.execute(
        select(func.count().filter(first.c.passed), func.count()).where(
            first.c.start_at >= start_at, first.c.start_at < end_at
        )
    ).one()
    return _rate(passed, tested)


def _enquiry_conversion(db: Session, start_at: datetime, end_at: datetime) -> Rate:
    # Every learner starts as an enquiry.
    enrolled, enquiries = db.execute(
        select(
            func.count().filter(Learner.status == LearnerStatus.ENROLLED), func.count()
        ).where(Learner.created_at >= start_at, Learner.created_at < end_at)
    ).one()
    return _rate(enrolled, enquiries)


def _vehicles(db: Session, start: date, end: date) -> list[VehicleCost]:
    costs = running_costs(db, start, end)
    vehicles = []
    for vehicle in db.scalars(select(Vehicle).order_by(Vehicle.name)):
        running = costs[vehicle.id]
        # A retired vehicle still counts in the periods when it was used.
        if vehicle.status == VehicleStatus.RETIRED and not any(running):
            continue
        cost = running.fuel_cost + running.maintenance_cost
        vehicles.append(
            VehicleCost(
                vehicle_id=vehicle.id,
                name=vehicle.name,
                distance_km=running.distance_km,
                running_cost=cost,
                cost_per_km=cost_per_km(cost, running.distance_km),
                breakdowns=running.breakdowns,
            )
        )
    return vehicles


def kpi_report(db: Session, start: date, end: date) -> KpiReport:
    start_at, end_at = day_bounds(start, end)
    courses = _courses(db, start_at, end_at)
    totals = {
        field: sum((getattr(course, field) for course in courses), ZERO)
        for field in Money.model_fields
    }
    return KpiReport(
        start_date=start,
        end_date=end,
        revenue=Revenue(**totals, outstanding=outstanding_dues(db, end_at)),
        courses=courses,
        vehicles=_vehicles(db, start, end),
        first_try_pass_rate=_first_try_pass_rate(db, start_at, end_at),
        enquiry_conversion=_enquiry_conversion(db, start_at, end_at),
    )


def _title(report: KpiReport) -> str:
    return f"FirstGear KPIs, {report.start_date} to {report.end_date}"


def _tables(report: KpiReport) -> list[tuple[str, list[list[str]]]]:
    """Title and rows, headings first: the same content for both file types."""

    def cells(*values: Any) -> list[str]:
        return ["N/A" if value is None else str(value) for value in values]

    def money(row: Money) -> list[str]:
        return cells(*(getattr(row, field) for field in Money.model_fields))

    def rate(name: str, row: Rate) -> list[str]:
        return cells(name, row.numerator, row.denominator, row.percent)

    return [
        (
            "Course income (Rs). Fees and GST are as invoiced.",
            [
                ["Course", "Collected", "Refunded", "Net", "School fees", "GST", "Govt fees"],
                *([course.name, *money(course)] for course in report.courses),
                ["Total", *money(report.revenue)],
            ],
        ),
        (
            "Outstanding dues (Rs)",
            [["At the end of", "Due"], cells(report.end_date, report.revenue.outstanding)],
        ),
        (
            "Vehicle running cost (Rs)",
            [
                ["Vehicle", "Distance km", "Cost", "Cost per km", "Breakdowns"],
                *(
                    cells(
                        v.name, v.distance_km, v.running_cost, v.cost_per_km, v.breakdowns
                    )
                    for v in report.vehicles
                ),
            ],
        ),
        (
            "Rates",
            [
                ["Rate", "Count", "Out of", "Percent"],
                rate("First-try RTO pass (of first tests)", report.first_try_pass_rate),
                rate("Enquiry conversion (of enquiries)", report.enquiry_conversion),
            ],
        ),
    ]


def to_csv(report: KpiReport) -> bytes:
    out = StringIO(newline="")
    writer = csv.writer(out)
    writer.writerow([_title(report)])
    for title, rows in _tables(report):
        writer.writerows([[], [title], *rows])
    # With a byte order mark, or Excel garbles names that are not in English.
    return out.getvalue().encode("utf-8-sig")


def to_pdf(report: KpiReport) -> bytes:
    def latin(value: str) -> str:
        # shortcut: built-in fonts are Latin only, embed one when names need Hindi.
        return value.encode("latin-1", "replace").decode("latin-1")

    pdf = FPDF()
    pdf.set_title(_title(report))
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 14)
    pdf.cell(text=_title(report), new_x="LMARGIN", new_y="NEXT")
    for title, rows in _tables(report):
        pdf.ln(5)
        pdf.set_font("Helvetica", "B", 10)
        pdf.cell(text=title, new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("Helvetica", size=8)
        numbers = len(rows[0]) - 1
        with pdf.table(
            col_widths=(3, *[1] * numbers), text_align=("LEFT", *["RIGHT"] * numbers)
        ) as table:
            for row in rows:
                table.row([latin(cell) for cell in row])
    return bytes(pdf.output())
