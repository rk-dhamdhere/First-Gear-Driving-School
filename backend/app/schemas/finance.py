from datetime import date, datetime
from calendar import monthrange
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.finance import PayrollStatus, PaymentMethod
from app.schemas.billing import AdjustmentOut, InvoiceOut, PaymentOut


class PaymentPage(BaseModel):
    items: list[PaymentOut]
    total: int
    offset: int
    limit: int


class InvoicePage(BaseModel):
    items: list[InvoiceOut]
    total: int
    offset: int
    limit: int


class ReceiptOut(BaseModel):
    receipt_number: str
    payment_id: UUID
    enrollment_id: UUID
    learner_id: UUID
    learner_name: str
    amount: Decimal
    method: PaymentMethod
    reference: str | None
    paid_at: datetime
    adjustments: list[AdjustmentOut]


class InvoiceDetailOut(InvoiceOut):
    amount_paid: Decimal
    balance_due: Decimal


class PayrollPeriodCreate(BaseModel):
    period_start: date
    period_end: date

    @model_validator(mode="after")
    def validate_month(self) -> "PayrollPeriodCreate":
        if self.period_end < self.period_start:
            raise ValueError("period_end must not precede period_start.")
        if (
            self.period_start.year != self.period_end.year
            or self.period_start.month != self.period_end.month
        ):
            raise ValueError("A payroll period must be within one calendar month.")
        if (
            self.period_start.day != 1
            or self.period_end.day
            != monthrange(self.period_start.year, self.period_start.month)[1]
        ):
            raise ValueError("A payroll period must cover the full calendar month.")
        return self


class PayrollGenerateResult(BaseModel):
    payroll_run_id: UUID
    status: PayrollStatus
    generated_entries: int
    total_compensation: Decimal


class PayrollLineOut(BaseModel):
    instructor_id: UUID
    instructor_name: str
    completed_sessions: int
    teaching_hours: Decimal
    compensation: Decimal


class PayrollPeriodOut(BaseModel):
    id: UUID
    period_start: date
    period_end: date
    status: PayrollStatus
    approved_by_user_id: UUID | None
    approved_at: datetime | None
    lines: list[PayrollLineOut]
    total_compensation: Decimal

    model_config = ConfigDict(from_attributes=True)


class PayrollPeriodPage(BaseModel):
    items: list[PayrollPeriodOut]
    total: int
    offset: int
    limit: int


class PayrollEmployeePeriod(BaseModel):
    period: PayrollPeriodOut
    instructor_line: PayrollLineOut | None


class PayrollEmployeeOut(BaseModel):
    instructor_id: UUID
    periods: list[PayrollEmployeePeriod]


class FinancialAnalyticsOut(BaseModel):
    start_date: date
    end_date: date
    grouping: Literal["day", "week", "month"]
    invoiced_total: Decimal
    school_fee_invoiced: Decimal
    gst_invoiced: Decimal
    government_fee_invoiced: Decimal
    gross_collections: Decimal
    refund_adjustments: Decimal
    net_collections: Decimal
    outstanding_receivables_as_of_end_date: Decimal
    approved_payroll_liability: Decimal
    payment_method_totals: dict[str, Decimal]
    revenue_trend: list[dict[str, Decimal | str]]
    package_collections: list[dict[str, str | Decimal]]
    unavailable_metrics: list[str] = Field(default_factory=list)


class OperationalAnalyticsOut(BaseModel):
    start_date: date
    end_date: date
    enrollment_metrics: dict[str, int | Decimal | None]
    instructor_metrics: dict[str, int | Decimal | None]
    fleet_metrics: dict[str, int | Decimal | None]
    scheduling_metrics: dict[str, int | Decimal | None]
    rto_metrics: dict[str, int | Decimal | None]
    unavailable_metrics: list[str] = Field(default_factory=list)


class DashboardAnalyticsOut(BaseModel):
    financial: FinancialAnalyticsOut
    operational: OperationalAnalyticsOut


class ReconciliationItem(BaseModel):
    payment_link_id: UUID
    provider: str
    requested_amount: Decimal
    received_amount: Decimal | None
    transaction_reference: str | None
    status: Literal["UNPAID", "MATCHED", "AMOUNT_MISMATCH", "OVER_BALANCE"]
    exception_reason: str | None = None
    created_at: datetime


class ReconciliationPage(BaseModel):
    items: list[ReconciliationItem]
    total: int
    offset: int
    limit: int
