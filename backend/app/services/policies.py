from calendar import monthrange
from datetime import date, datetime, timedelta
from enum import StrEnum

from app.models.onboarding import Learner, LearnerStatus
from app.models.reliability import FollowUpStopReason


class LicenceValidityStatus(StrEnum):
    WAITING = "waiting"
    ELIGIBLE = "eligible"
    EXPIRING_SOON = "expiring_soon"
    EXPIRED = "expired"


def add_calendar_months(value: date, months: int) -> date:
    month_index = value.year * 12 + value.month - 1 + months
    year, zero_based_month = divmod(month_index, 12)
    if not 1 <= year <= 9999:
        raise ValueError("Month adjustment is outside the supported date range.")

    month = zero_based_month + 1
    day = min(value.day, monthrange(year, month)[1])
    return date(year, month, day)


def calculate_licence_eligibility_date(issue_date: date) -> date:
    return issue_date + timedelta(days=30)


def resolve_licence_expiry_date(
    issue_date: date,
    verified_expiry_date: date | None = None,
) -> date:
    if verified_expiry_date is not None:
        return verified_expiry_date
    return add_calendar_months(issue_date, 6)


def get_licence_validity_status(
    issue_date: date,
    as_of_date: date,
    verified_expiry_date: date | None = None,
) -> LicenceValidityStatus:
    expiry_date = resolve_licence_expiry_date(issue_date, verified_expiry_date)
    if as_of_date > expiry_date:
        return LicenceValidityStatus.EXPIRED
    if as_of_date < calculate_licence_eligibility_date(issue_date):
        return LicenceValidityStatus.WAITING
    if as_of_date >= add_calendar_months(expiry_date, -1):
        return LicenceValidityStatus.EXPIRING_SOON
    return LicenceValidityStatus.ELIGIBLE


def should_deduct_quota_for_cancellation(
    scheduled_start: datetime,
    cancelled_at: datetime,
    *,
    policy_allows_late_deduction: bool,
    cutoff: timedelta = timedelta(hours=3),
) -> bool:
    if cutoff < timedelta(0):
        raise ValueError("Cancellation cutoff cannot be negative.")
    if (scheduled_start.utcoffset() is None) != (cancelled_at.utcoffset() is None):
        raise ValueError("Timestamps must both be timezone-aware or both be naive.")
    if not policy_allows_late_deduction:
        return False

    time_until_lesson = scheduled_start - cancelled_at
    return timedelta(0) <= time_until_lesson < cutoff


def follow_up_stop_reason(learner: Learner) -> FollowUpStopReason | None:
    if learner.status in (LearnerStatus.TRIAL, LearnerStatus.ENROLLED):
        return FollowUpStopReason.CONVERTED
    if learner.status == LearnerStatus.COLD_CLOSED:
        return FollowUpStopReason.CLOSED
    if learner.follow_up_opted_out_at is not None:
        return FollowUpStopReason.OPTED_OUT
    return None
