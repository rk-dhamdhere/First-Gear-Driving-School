from datetime import datetime
from decimal import Decimal
from typing import Annotated, Self
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.models.finance import InvoiceKind, PaymentMethod
from app.schemas.common import Name, OrmModel
from app.schemas.reservations import Reason

Money = Annotated[Decimal, Field(ge=0, max_digits=10, decimal_places=2)]


class Once(BaseModel):
    # Made by the client per action and sent again on a retry, so nothing is added twice.
    idempotency_key: UUID


class InvoiceCreate(Once):
    enrollment_id: UUID
    # COURSE bills the agreed price. EXTRA is owed on top of it, such as extra lessons.
    kind: InvoiceKind = InvoiceKind.COURSE
    # Before GST, which is added on top of this amount only.
    school_fee_amount: Money
    # Passed on to the government without GST. Always stated, even when 0.
    govt_licence_fee_amount: Money

    @model_validator(mode="after")
    def check(self) -> Self:
        if not self.school_fee_amount + self.govt_licence_fee_amount:
            raise ValueError("An invoice needs an amount.")
        return self


class PaymentCreate(Once):
    """One method each: a split payment is sent as several payments."""

    enrollment_id: UUID
    amount: Annotated[Money, Field(gt=0)]
    method: PaymentMethod
    # Card slip number or UPI transaction ID.
    reference: Name | None = None

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.method != PaymentMethod.CASH and self.reference is None:
            raise ValueError("Card and UPI payments need a reference.")
        return self


class AdjustmentCreate(Once):
    # Negative for a refund or reversal, positive to undo one.
    amount: Annotated[Decimal, Field(max_digits=10, decimal_places=2)]
    # The learner can read this.
    reason: Reason


class InvoiceOut(OrmModel):
    id: UUID
    enrollment_id: UUID
    kind: InvoiceKind
    invoice_number: str
    school_fee_amount: Decimal
    gst_amount: Decimal
    govt_licence_fee_amount: Decimal
    total_amount: Decimal
    issued_at: datetime


class AdjustmentOut(OrmModel):
    id: UUID
    amount: Decimal
    reason: str
    created_at: datetime


class PaymentOut(OrmModel):
    id: UUID
    enrollment_id: UUID
    amount: Decimal
    method: PaymentMethod
    reference: str | None
    paid_at: datetime
    adjustments: list[AdjustmentOut] = []


class BillingOut(BaseModel):
    invoices: list[InvoiceOut]
    payments: list[PaymentOut]
    invoiced: Decimal
    # Payments after refunds.
    received: Decimal
    # From the agreed price and the invoices; negative when net payments exceed it.
    due: Decimal
