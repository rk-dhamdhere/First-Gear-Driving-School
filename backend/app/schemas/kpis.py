from datetime import date
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel


class Money(BaseModel):
    # What was paid in the period, with GST and government fees.
    collected: Decimal
    refunded: Decimal
    net_collected: Decimal
    # From the invoices of the period: a payment is not split between these.
    school_fees_invoiced: Decimal
    gst_invoiced: Decimal
    government_fees_invoiced: Decimal


class Revenue(Money):
    # Unpaid invoices of all learners at the end of the period, however old.
    outstanding: Decimal


class CourseIncome(Money):
    package_id: UUID
    name: str


class VehicleCost(BaseModel):
    vehicle_id: UUID
    name: str
    distance_km: int | None
    # Fuel and maintenance.
    running_cost: Decimal
    # None (N/A) when the distance is unknown or zero.
    cost_per_km: Decimal | None
    breakdowns: int


class Rate(BaseModel):
    numerator: int
    denominator: int
    # None (N/A) when the denominator is 0.
    percent: Decimal | None


class KpiReport(BaseModel):
    # Both days included, in school time.
    start_date: date
    end_date: date
    revenue: Revenue
    courses: list[CourseIncome]
    vehicles: list[VehicleCost]
    # Learners whose first test was in the period, and how many of them passed it.
    first_try_pass_rate: Rate
    # Enquiries received in the period, and how many have enrolled since.
    enquiry_conversion: Rate


class OwnerKpis(BaseModel):
    selected: KpiReport
    today: KpiReport
    # From Monday.
    this_week: KpiReport
    this_month: KpiReport
