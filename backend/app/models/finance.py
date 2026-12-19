from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Enum,
    ForeignKey,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAt, UpdatedAt, UuidPk


class PaymentMethod(StrEnum):
    CASH = "CASH"
    CARD = "CARD"
    UPI = "UPI"


class InvoiceKind(StrEnum):
    # The package itself: all of these together are part of the agreed price.
    COURSE = "COURSE"
    # Anything on top of the package, such as extra lessons.
    EXTRA = "EXTRA"


class PayrollStatus(StrEnum):
    DRAFT = "DRAFT"
    APPROVED = "APPROVED"
    PAID = "PAID"


class Invoice(Base):
    __tablename__ = "invoices"
    __table_args__ = (
        CheckConstraint(
            "school_fee_amount >= 0 AND gst_amount >= 0"
            " AND govt_licence_fee_amount >= 0",
            name="money",
        ),
    )

    id: Mapped[UuidPk]
    enrollment_id: Mapped[UUID] = mapped_column(
        ForeignKey("enrollments.id"), index=True
    )
    kind: Mapped[InvoiceKind] = mapped_column(
        Enum(InvoiceKind, name="invoice_kind"), server_default="COURSE"
    )
    invoice_number: Mapped[str] = mapped_column(String(50), unique=True)
    school_fee_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    gst_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    # Passed on to the government; not school revenue. No defaults: state 0 explicitly.
    govt_licence_fee_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    issued_at: Mapped[datetime] = mapped_column(server_default=func.now())
    created_at: Mapped[CreatedAt]


class Payment(Base):
    """Append-only: a trigger created in the migration rejects changes."""

    __tablename__ = "payments"
    __table_args__ = (CheckConstraint("amount > 0", name="money"),)

    id: Mapped[UuidPk]
    enrollment_id: Mapped[UUID] = mapped_column(
        ForeignKey("enrollments.id"), index=True
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    method: Mapped[PaymentMethod] = mapped_column(
        Enum(PaymentMethod, name="payment_method")
    )
    # Card slip number or UPI transaction ID.
    reference: Mapped[str | None] = mapped_column(String(255))
    idempotency_key: Mapped[str] = mapped_column(String(255), unique=True)
    # Set for gateway payments only; a repeated webhook cannot add it twice.
    provider_txn_id: Mapped[str | None] = mapped_column(String(255), unique=True)
    # NULL when a payment webhook recorded it, not a person.
    received_by_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    paid_at: Mapped[datetime] = mapped_column(server_default=func.now())
    created_at: Mapped[CreatedAt]


class PaymentAdjustment(Base):
    """Append-only, like payments. Net received = payment + its adjustments."""

    __tablename__ = "payment_adjustments"
    __table_args__ = (CheckConstraint("amount <> 0", name="money"),)

    id: Mapped[UuidPk]
    adjusts_payment_id: Mapped[UUID] = mapped_column(
        ForeignKey("payments.id"), index=True
    )
    # Signed: negative for a refund or reversal.
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    reason: Mapped[str] = mapped_column(Text)
    idempotency_key: Mapped[str] = mapped_column(String(255), unique=True)
    created_by_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[CreatedAt]


class PayrollRun(Base):
    """Pay is the sum of the time entries attached to the run."""

    __tablename__ = "payroll_runs"
    __table_args__ = (
        UniqueConstraint("period_start", "period_end"),
        CheckConstraint("period_end >= period_start", name="period_in_order"),
        CheckConstraint(
            "(status = 'DRAFT') = (approved_at IS NULL)"
            " AND (approved_at IS NULL) = (approved_by_user_id IS NULL)",
            name="approval_recorded",
        ),
    )

    id: Mapped[UuidPk]
    period_start: Mapped[date]
    period_end: Mapped[date]
    status: Mapped[PayrollStatus] = mapped_column(
        Enum(PayrollStatus, name="payroll_status"), server_default="DRAFT"
    )
    approved_by_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    approved_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class InstructorTimeEntry(Base):
    __tablename__ = "instructor_time_entries"
    __table_args__ = (
        CheckConstraint("ended_at > started_at", name="ends_after_start"),
        CheckConstraint("hourly_rate >= 0", name="money"),
    )

    id: Mapped[UuidPk]
    instructor_id: Mapped[UUID] = mapped_column(
        ForeignKey("instructors.id"), index=True
    )
    # NULL for paid time outside a booking.
    reservation_id: Mapped[UUID | None] = mapped_column(ForeignKey("reservations.id"))
    # One run at most, so no hour is paid twice.
    payroll_run_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("payroll_runs.id"), index=True
    )
    started_at: Mapped[datetime]
    ended_at: Mapped[datetime]
    # Copied from the instructor, so a later raise does not change past pay.
    hourly_rate: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class PaymentProvider(StrEnum):
    RAZORPAY = "RAZORPAY"
    CASHFREE = "CASHFREE"


class PaymentLink(Base):
    """`id` is the reference_id (Razorpay) or link_id (Cashfree) of the link."""

    __tablename__ = "payment_links"
    __table_args__ = (CheckConstraint("amount > 0", name="money"),)

    id: Mapped[UuidPk]
    enrollment_id: Mapped[UUID] = mapped_column(
        ForeignKey("enrollments.id"), index=True
    )
    provider: Mapped[PaymentProvider] = mapped_column(
        Enum(PaymentProvider, name="payment_provider")
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    created_by_user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[CreatedAt]
