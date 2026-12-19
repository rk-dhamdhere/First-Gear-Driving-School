from datetime import date, datetime, timedelta, timezone

import pytest

from app.services.policies import (
    LicenceValidityStatus,
    add_calendar_months,
    calculate_licence_eligibility_date,
    get_licence_validity_status,
    resolve_licence_expiry_date,
    should_deduct_quota_for_cancellation,
)


@pytest.mark.parametrize(
    ("value", "months", "expected"),
    [
        (date(2024, 8, 31), 6, date(2025, 2, 28)),
        (date(2023, 8, 31), 6, date(2024, 2, 29)),
        (date(2024, 3, 31), -1, date(2024, 2, 29)),
    ],
)
def test_add_calendar_months_clamps_to_last_day(
    value: date,
    months: int,
    expected: date,
) -> None:
    assert add_calendar_months(value, months) == expected


def test_licence_eligibility_is_thirty_days_after_issue() -> None:
    issue_date = date(2026, 1, 1)

    assert calculate_licence_eligibility_date(issue_date) == date(2026, 1, 31)


def test_verified_expiry_date_takes_precedence_over_default() -> None:
    issue_date = date(2026, 1, 31)

    assert resolve_licence_expiry_date(issue_date) == date(2026, 7, 31)
    assert resolve_licence_expiry_date(
        issue_date,
        date(2026, 8, 15),
    ) == date(2026, 8, 15)


@pytest.mark.parametrize(
    ("as_of_date", "expected_status"),
    [
        (date(2026, 1, 30), LicenceValidityStatus.WAITING),
        (date(2026, 1, 31), LicenceValidityStatus.ELIGIBLE),
        (date(2026, 6, 30), LicenceValidityStatus.EXPIRING_SOON),
        (date(2026, 7, 31), LicenceValidityStatus.EXPIRING_SOON),
        (date(2026, 8, 1), LicenceValidityStatus.EXPIRED),
    ],
)
def test_licence_validity_status_boundaries(
    as_of_date: date,
    expected_status: LicenceValidityStatus,
) -> None:
    assert get_licence_validity_status(
        date(2026, 1, 1),
        as_of_date,
        verified_expiry_date=date(2026, 7, 31),
    ) == expected_status


def test_late_cancellation_deducts_only_when_policy_allows() -> None:
    scheduled_start = datetime(2026, 3, 1, 10, tzinfo=timezone.utc)
    within_cutoff = scheduled_start - timedelta(hours=2, minutes=59)
    at_cutoff = scheduled_start - timedelta(hours=3)

    assert should_deduct_quota_for_cancellation(
        scheduled_start,
        within_cutoff,
        policy_allows_late_deduction=True,
    )
    assert not should_deduct_quota_for_cancellation(
        scheduled_start,
        at_cutoff,
        policy_allows_late_deduction=True,
    )
    assert not should_deduct_quota_for_cancellation(
        scheduled_start,
        within_cutoff,
        policy_allows_late_deduction=False,
    )


def test_cancellation_after_lesson_start_is_not_a_late_cancellation() -> None:
    scheduled_start = datetime(2026, 3, 1, 10, tzinfo=timezone.utc)

    assert not should_deduct_quota_for_cancellation(
        scheduled_start,
        scheduled_start + timedelta(minutes=1),
        policy_allows_late_deduction=True,
    )


def test_cancellation_requires_matching_timezone_awareness() -> None:
    with pytest.raises(ValueError, match="timezone-aware"):
        should_deduct_quota_for_cancellation(
            datetime(2026, 3, 1, 10),
            datetime(2026, 3, 1, 9, tzinfo=timezone.utc),
            policy_allows_late_deduction=True,
        )


def test_negative_cancellation_cutoff_is_rejected() -> None:
    with pytest.raises(ValueError, match="cannot be negative"):
        should_deduct_quota_for_cancellation(
            datetime(2026, 3, 1, 10),
            datetime(2026, 3, 1, 9),
            policy_allows_late_deduction=True,
            cutoff=timedelta(minutes=-1),
        )
