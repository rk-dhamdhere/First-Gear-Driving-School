"""Owner KPIs and their exports, with every figure worked out by hand."""

import csv
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from io import StringIO
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AuditEvent,
    BreakdownIncident,
    Enrollment,
    FuelLog,
    Instructor,
    Invoice,
    Learner,
    Package,
    Payment,
    PaymentAdjustment,
    Reservation,
    RtoCase,
    User,
    Vehicle,
    VehicleMaintenanceLog,
)
from app.models.finance import PaymentMethod
from app.models.identity import UserRole
from app.models.onboarding import LearnerStatus, VehicleType
from app.models.scheduling import Gender, ReservationType, ShiftType, VehicleStatus
from app.services.automation import SCHOOL_TIMEZONE
from app.services.learners import new_enrollment
from tests.conftest import new_phone
from tests.test_automation import add_user, client, db, token  # noqa: F401

# ruff: noqa: F811  (pytest fixtures)

URL = "/api/v1/owner/kpis"
MARCH = {"start_date": "2030-03-01", "end_date": "2030-03-31"}


def on(day: int, month: int = 3, hour: int = 12) -> datetime:
    return datetime(2030, month, day, hour, tzinfo=SCHOOL_TIMEZONE)


@pytest.fixture
def owner(db: Session) -> User:
    return add_user(db, UserRole.OWNER, new_phone())


@pytest.fixture
def car(db: Session) -> Vehicle:
    vehicle = Vehicle(
        name="KPI car",
        registration_number="KPI-1",
        vehicle_type=VehicleType.CAR,
        model="Test",
        is_dual_control=True,
    )
    db.add(vehicle)
    db.flush()
    return vehicle


def kpis(client: TestClient, owner: User, **dates: str) -> dict[str, Any]:
    response = client.get(URL, params=dates or MARCH, headers=token(owner.id))
    assert response.status_code == 200, response.text
    return response.json()


def enroll(
    db: Session, code: str = "CAR_LEARNER", enquired: datetime | None = None
) -> Enrollment:
    learner = Learner(
        full_name="Asha",
        phone=new_phone(),
        status=LearnerStatus.ENROLLED,
        created_at=enquired or on(1, month=1),
    )
    db.add(learner)
    db.flush()
    package = db.scalars(select(Package).where(Package.code == code)).one()
    enrollment = new_enrollment(learner.id, package)
    db.add(enrollment)
    db.flush()
    return enrollment


def invoice(db: Session, to: Enrollment, at: datetime, *amounts: int) -> None:
    school, gst, government = amounts
    db.add(
        Invoice(
            enrollment_id=to.id,
            invoice_number=uuid4().hex,
            school_fee_amount=school,
            gst_amount=gst,
            govt_licence_fee_amount=government,
            issued_at=at,
        )
    )
    db.flush()


def pay(db: Session, by: Enrollment, at: datetime, amount: int) -> Payment:
    payment = Payment(
        enrollment_id=by.id,
        amount=amount,
        method=PaymentMethod.CASH,
        idempotency_key=uuid4().hex,
        paid_at=at,
    )
    db.add(payment)
    db.flush()
    return payment


def adjust(db: Session, payment: Payment, at: datetime, amount: int) -> None:
    db.add(
        PaymentAdjustment(
            adjusts_payment_id=payment.id,
            amount=amount,
            reason="Test",
            idempotency_key=uuid4().hex,
            created_at=at,
        )
    )
    db.flush()


def money(row: dict[str, Any], *fields: str) -> list[Decimal]:
    return [Decimal(row[field]) for field in fields]


@pytest.mark.parametrize("path", [URL, f"{URL}/export?format=csv"])
@pytest.mark.parametrize("role", [role for role in UserRole if role != UserRole.OWNER])
def test_only_the_owner_sees_kpis(
    client: TestClient, db: Session, role: UserRole, path: str
) -> None:
    user = add_user(db, role, new_phone())

    assert client.get(path, headers=token(user.id)).status_code == 403
    assert client.get(path).status_code == 401
    assert db.scalar(select(AuditEvent.id).limit(1)) is None


def test_revenue_keeps_refunds_dues_and_government_fees_apart(
    client: TestClient, db: Session, owner: User
) -> None:
    in_debt, in_credit = enroll(db), enroll(db, "TWO_WHEELER")
    invoice(db, in_debt, on(2), 1000, 180, 350)
    first = pay(db, in_debt, on(3), 600)
    adjust(db, first, on(4), -200)
    adjust(db, first, on(5), 50)
    pay(db, in_credit, on(6), 500)
    # Other months count towards the dues only.
    invoice(db, in_debt, on(20, month=2), 100, 18, 0)
    pay(db, in_debt, on(1, month=4), 1000)

    report = kpis(client, owner)["selected"]

    revenue = report["revenue"]
    assert money(revenue, "collected", "refunded", "net_collected") == [1100, 150, 950]
    assert money(
        revenue, "school_fees_invoiced", "gst_invoiced", "government_fees_invoiced"
    ) == [1000, 180, 350]
    # Like their bills: 7500 + 350 - 450, and 3500 - 500, also for what is not invoiced.
    assert Decimal(revenue["outstanding"]) == 10400
    names = {
        package.id: package.code for package in db.scalars(select(Package)).all()
    }
    income = {
        names[UUID(course["package_id"])]: Decimal(course["net_collected"])
        for course in report["courses"]
    }
    assert income.pop("CAR_LEARNER") == 450
    assert income.pop("TWO_WHEELER") == 500
    assert set(income.values()) == {0}


def test_days_are_whole_days_in_school_time(
    client: TestClient, db: Session, owner: User
) -> None:
    learner = enroll(db)
    for at, amount in (
        (on(1, hour=0), 1),
        (datetime.combine(date(2030, 3, 31), time.max, SCHOOL_TIMEZONE), 10),
        (on(1, hour=0) - timedelta(microseconds=1), 100),
        (on(1, month=4, hour=0), 1000),
    ):
        pay(db, learner, at, amount)

    assert Decimal(kpis(client, owner)["selected"]["revenue"]["collected"]) == 11


def test_periods_run_until_today(client: TestClient, db: Session, owner: User) -> None:
    today = datetime.now(SCHOOL_TIMEZONE).date()
    noon = datetime.combine(today, time(12), SCHOOL_TIMEZONE)
    learner = enroll(db)
    pay(db, learner, noon, 5)
    pay(db, learner, noon - timedelta(days=400), 70)

    # Without dates, this month is selected.
    answer = client.get(URL, headers=token(owner.id)).json()

    assert answer["selected"] == answer["this_month"]
    starts = {
        "today": today,
        "this_week": today - timedelta(days=today.weekday()),
        "this_month": today.replace(day=1),
    }
    for period, start in starts.items():
        report = answer[period]
        assert (report["start_date"], report["end_date"]) == (str(start), str(today))
        assert Decimal(report["revenue"]["collected"]) == 5


def test_cost_per_km_uses_one_period_and_is_not_available_without_distance(
    client: TestClient, db: Session, owner: User, car: Vehicle
) -> None:
    def fuel(at: datetime, odometer_km: int, cost: int) -> None:
        db.add(
            FuelLog(
                vehicle_id=car.id,
                filled_at=at,
                litres=10,
                cost=cost,
                odometer_km=odometer_km,
            )
        )
        db.flush()

    def row() -> dict[str, Any]:
        return next(
            v
            for v in kpis(client, owner)["selected"]["vehicles"]
            if v["vehicle_id"] == str(car.id)
        )

    assert (row()["distance_km"], row()["cost_per_km"]) == (None, None)

    fuel(on(2), 5000, 1000)
    zero = row()
    assert (zero["distance_km"], zero["cost_per_km"]) == (0, None)
    assert Decimal(zero["running_cost"]) == 1000

    fuel(on(1, month=2), 1000, 9999)
    db.add(
        VehicleMaintenanceLog(
            vehicle_id=car.id,
            service_date=date(2030, 3, 31),
            description="Service",
            odometer_km=5400,
            cost=800,
        )
    )
    for at in (on(5), on(9), on(9, month=4)):
        db.add(
            BreakdownIncident(
                vehicle_id=car.id,
                reported_by_user_id=owner.id,
                occurred_at=at,
                description="Test",
            )
        )
    car.status = VehicleStatus.RETIRED
    db.flush()

    used = row()
    assert (used["distance_km"], used["breakdowns"]) == (400, 2)
    assert Decimal(used["cost_per_km"]) == Decimal("4.50")
    may = {"start_date": "2030-05-01", "end_date": "2030-05-31"}
    assert kpis(client, owner, **may)["selected"]["vehicles"] == []


def test_only_the_first_rto_test_of_a_learner_counts(
    client: TestClient, db: Session, owner: User, car: Vehicle
) -> None:
    instructor = Instructor(
        user_id=add_user(db, UserRole.INSTRUCTOR, new_phone()).id,
        gender=Gender.MALE,
        hourly_rate=1,
        shift_type=ShiftType.SPLIT,
    )
    db.add(instructor)
    db.flush()

    def results(*tests: tuple[datetime, bool]) -> None:
        case = RtoCase(enrollment_id=enroll(db).id)
        db.add(case)
        for at, passed in tests:
            test = Reservation(
                reservation_type=ReservationType.RTO_DUTY,
                vehicle_id=car.id,
                instructor_id=instructor.id,
                start_at=at,
                end_at=at + timedelta(hours=1),
            )
            db.add(test)
            db.flush()
            db.add(
                AuditEvent(
                    action="rto_case.result_recorded",
                    entity_type="rto_cases",
                    entity_id=case.id,
                    details={"passed": passed, "reservation_id": str(test.id)},
                )
            )
        db.flush()

    nothing = kpis(client, owner)["selected"]["first_try_pass_rate"]
    assert nothing == {"numerator": 0, "denominator": 0, "percent": None}

    results((on(4), True))
    results((on(5), False), (on(20), True))
    results((on(6), False))
    # First tried in February, so not in March at all.
    results((on(7, month=2), False), (on(8), True))

    rate = kpis(client, owner)["selected"]["first_try_pass_rate"]
    assert (rate["numerator"], rate["denominator"]) == (1, 3)
    assert Decimal(rate["percent"]) == Decimal("33.3")


def test_conversion_follows_the_enquiries_of_the_period(
    client: TestClient, db: Session, owner: User
) -> None:
    enroll(db, enquired=on(1))
    enroll(db, enquired=on(1, month=2))
    for status in (LearnerStatus.ENQUIRY, LearnerStatus.COLD_CLOSED):
        db.add(
            Learner(
                full_name="X", phone=new_phone(), status=status, created_at=on(31)
            )
        )
    db.flush()

    rate = kpis(client, owner)["selected"]["enquiry_conversion"]

    assert (rate["numerator"], rate["denominator"]) == (1, 3)
    april = {"start_date": "2030-04-01", "end_date": "2030-04-30"}
    empty = kpis(client, owner, **april)["selected"]["enquiry_conversion"]
    assert empty == {"numerator": 0, "denominator": 0, "percent": None}


@pytest.mark.parametrize(
    "params",
    [
        {"start_date": "2030-03-02", "end_date": "2030-03-01"},
        {"end_date": "9999-12-31"},
        {"start_date": "0001-01-01"},
        {"start_date": "yesterday"},
    ],
)
def test_impossible_dates_are_refused(
    client: TestClient, owner: User, params: dict[str, str]
) -> None:
    for path in (URL, f"{URL}/export"):
        response = client.get(
            path, params=params | {"format": "csv"}, headers=token(owner.id)
        )
        assert response.status_code == 422


def test_exports_hold_the_kpis_and_are_audited(
    client: TestClient, db: Session, owner: User, car: Vehicle
) -> None:
    # Not Latin: the PDF cannot show it, but must not fail on it.
    car.name = "गाड़ी"
    learner = enroll(db, enquired=on(1))
    pay(db, learner, on(2), 1234)

    def export(kind: str) -> Any:
        response = client.get(
            f"{URL}/export", params=MARCH | {"format": kind}, headers=token(owner.id)
        )
        assert response.status_code == 200
        assert response.headers["content-disposition"] == (
            f'attachment; filename="firstgear-kpis-2030-03-01-to-2030-03-31.{kind}"'
        )
        return response

    sheet, document = export("csv"), export("pdf")

    rows = list(csv.reader(StringIO(sheet.content.decode("utf-8-sig"))))
    package = db.get_one(Package, learner.package_id).name
    assert next(r for r in rows if r[:1] == [package])[1:4] == [
        "1234.00",
        "0.00",
        "1234.00",
    ]
    assert ["गाड़ी", "N/A", "0", "N/A", "0"] in rows
    assert ["First-try RTO pass (of first tests)", "0", "0", "N/A"] in rows
    assert ["Enquiry conversion (of enquiries)", "1", "1", "100.0"] in rows
    assert document.headers["content-type"] == "application/pdf"
    assert document.content.startswith(b"%PDF-") and b"%%EOF" in document.content[-8:]

    audits = db.scalars(
        select(AuditEvent).where(AuditEvent.action == "kpis.exported")
    ).all()
    assert {audit.actor_user_id for audit in audits} == {owner.id}
    assert sorted(audit.details["format"] for audit in audits) == ["csv", "pdf"]
    assert all(audit.details.items() >= MARCH.items() for audit in audits)

    bad = client.get(f"{URL}/export?format=xls", headers=token(owner.id))
    assert bad.status_code == 422
