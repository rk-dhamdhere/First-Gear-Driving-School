"""Fill an empty development database with the presentation data.

    python -m app.db.demo

Run it on a new database only, shortly before the presentation: during school hours it
also adds lessons that are happening right now, for the live map and the lesson codes.
"""

from datetime import UTC, datetime, time, timedelta
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.endpoints.billing import _invoice_number
from app.core.config import settings
from app.db.seed import (
    seed_packages,
    seed_sample_fleet,
    seed_sample_learners,
    seed_sample_theory,
)
from app.db.session import SessionLocal
from app.models import (
    BreakdownIncident,
    Enrollment,
    FollowUpLog,
    FuelLog,
    Instructor,
    Invoice,
    Learner,
    Lesson,
    LessonScorecard,
    MockTestAttempt,
    Package,
    ParentLearnerLink,
    Payment,
    PaymentAdjustment,
    Reservation,
    RtoCase,
    Simulator,
    SimulatorSession,
    User,
    Vehicle,
    VehicleMaintenanceLog,
)
from app.models.finance import PaymentMethod
from app.models.identity import UserRole
from app.models.onboarding import LearnerStatus, VehicleType
from app.models.scheduling import ReservationType
from app.models.training import LessonType, ProofPhase, RtoStatus, SessionStatus
from app.services import lesson_proofs
from app.services.automation import FOLLOW_UP_DELAYS, SCHOOL_TIMEZONE
from app.services.booking import Booking, find_free_slots
from app.services.events import record
from app.services.learners import new_enrollment
from app.services.passports import sign_off
from app.services.policies import (
    calculate_licence_eligibility_date,
    resolve_licence_expiry_date,
)

# Made-up people. Their numbers start with 0, so no message can reach a real person.
NAMES = {
    "+910000000101": "Rajesh Deshpande",
    "+910000000102": "Pooja Shinde",
    "+910000000001": "Anjali Pawar",
    "+910000000002": "Suresh Jadhav",
    "+910000000003": "Nikhil Bhosale",
    "+910000000004": "Kavita More",
    "+910000000005": "Amit Gaikwad",
    "+910000000006": "Prakash Salunkhe",
    "+910000000007": "Deepa Kale",
    "+910000000008": "Sandeep Chavan",
    "+910000000009": "Manoj Thorat",
    "+910000000010": "Ravi Kamble",
    "+910000000201": "Ananya Kulkarni",
    "+910000000202": "Rohan Deshmukh",
    "+910000000203": "Meera Joshi",
    "+910000000204": "Vikram Shah",
    "+910000000205": "Arjun Nair",
    "+910000000206": "Sneha Patil",
}
MORE_LEARNERS = [
    ("+910000000207", "Kavya Rao", "CAR_LICENCE", "Karve Nagar, Pune"),
    ("+910000000208", "Imran Shaikh", "CAR_LEARNER", "Camp, Pune"),
]
PARENT = ("+910000000301", "Sunita Kulkarni")

SKILLS = ("clutch control", "reverse parking", "mirror checks", "lane discipline")
MINUTE = timedelta(minutes=1)


class Demo:
    """The calls that build one learner's history, through the real booking rules."""

    def __init__(self, db: Session, now: datetime) -> None:
        self.db, self.now = db, now
        self.today = now.astimezone(SCHOOL_TIMEZONE).date()
        self.officer = self.user("+910000000102")

    def user(self, phone: str) -> User:
        return self.db.scalars(select(User).where(User.phone == phone)).one()

    def learner(self, phone: str) -> tuple[Learner, Enrollment | None]:
        learner = self.db.scalars(select(Learner).where(Learner.phone == phone)).one()
        return learner, self.db.scalar(
            select(Enrollment).where(Enrollment.learner_id == learner.id)
        )

    def vehicle(self, name: str) -> Vehicle:
        return self.db.scalars(select(Vehicle).where(Vehicle.name == name)).one()

    def at(self, days: int, clock: str) -> datetime:
        day = self.today + timedelta(days=days)
        return datetime.combine(day, time.fromisoformat(clock), SCHOOL_TIMEZONE)

    def reserve(
        self,
        kind: ReservationType,
        learner: Learner,
        start: datetime,
        minutes: int,
        vehicle: Vehicle | None = None,
        buffer_min: int = 0,
    ) -> Reservation:
        """Takes the wanted time, or the nearest free one within a day."""
        slot = find_free_slots(
            self.db,
            Booking(
                learner_id=learner.id,
                start_at=start,
                end_at=start + minutes * MINUTE,
                not_before=start,
                buffer_min=buffer_min,
                on_simulator=vehicle is None,
                vehicle_id=vehicle.id if vehicle else None,
                fixed=("vehicle_id",) if vehicle else (),
                wants_woman_instructor=learner.wants_woman_instructor,
            ),
            days=2,
            limit=1,
        )[0]
        reservation = Reservation(
            reservation_type=kind, travel_buffer_min=buffer_min, **slot
        )
        self.db.add(reservation)
        self.db.flush()
        return reservation

    def lesson(
        self,
        learner: Learner,
        enrollment: Enrollment | None,
        vehicle: Vehicle,
        start: datetime,
    ) -> tuple[Lesson, Reservation]:
        minutes = enrollment.lesson_duration_min if enrollment else 30
        reservation = self.reserve(
            ReservationType.LESSON, learner, start, minutes, vehicle, buffer_min=15
        )
        kind = LessonType.COURSE if enrollment else LessonType.TRIAL
        if enrollment and enrollment.lesson_quota == 1:
            kind = LessonType.REFRESHER
        lesson = Lesson(
            reservation_id=reservation.id,
            learner_id=learner.id,
            enrollment_id=enrollment.id if enrollment else None,
            lesson_type=kind,
        )
        self.db.add(lesson)
        self.db.flush()
        return lesson, reservation

    def instructor_user(self, reservation: Reservation) -> User:
        instructor = self.db.get_one(Instructor, reservation.instructor_id)
        return self.db.get_one(User, instructor.user_id)

    def prove(
        self, lesson: Lesson, reservation: Reservation, phase: ProofPhase, at: datetime
    ) -> None:
        """The learner's code and the instructor's entry, with the odometer reading."""
        learner = self.db.get_one(Learner, lesson.learner_id)
        vehicle = self.db.get_one(Vehicle, reservation.vehicle_id)
        if phase is ProofPhase.END:
            vehicle.odometer_km += 12
        code, _ = lesson_proofs.issue_code(
            self.db, self.db.get_one(User, learner.user_id), lesson.id, phase, at
        )
        lesson_proofs.verify_code(
            self.db,
            self.instructor_user(reservation),
            lesson.id,
            phase,
            code,
            vehicle.odometer_km,
            at + MINUTE,
        )

    def taught(
        self,
        learner: Learner,
        enrollment: Enrollment,
        vehicle: Vehicle,
        first_day: int,
        count: int,
        ratings: tuple[int, int],
        clock: str,
        scored: bool = True,
    ) -> Reservation:
        """One finished lesson a day. Ratings climb from the first value to the second."""
        low, high = ratings
        for number in range(count):
            lesson, reservation = self.lesson(
                learner, enrollment, vehicle, self.at(first_day + number, clock)
            )
            self.prove(lesson, reservation, ProofPhase.START, reservation.start_at)
            self.prove(lesson, reservation, ProofPhase.END, reservation.end_at)
            if number == count - 1 and not scored:
                break
            rating = low + (high - low) * (number + 1) // count
            self.db.add(
                LessonScorecard(
                    lesson_id=lesson.id,
                    skill_ratings={
                        skill: max(rating - (index == number % 4), 1)
                        for index, skill in enumerate(SKILLS)
                    },
                    public_note="Steady progress. Practise mirror checks before turning.",
                    internal_note="Gets nervous in heavy traffic. Keep to quiet roads.",
                    created_at=reservation.end_at,
                    updated_at=reservation.end_at,
                )
            )
        self.db.flush()
        return reservation

    def simulator(self, learner: Learner, enrollment: Enrollment, *days: int) -> None:
        for day in days:
            reservation = self.reserve(
                ReservationType.SIMULATOR, learner, self.at(day, "15:00"), 30
            )
            self.db.add(
                SimulatorSession(
                    reservation_id=reservation.id,
                    enrollment_id=enrollment.id,
                    status=SessionStatus.COMPLETED,
                )
            )

    def mock_tests(self, learner: Learner, *correct: int) -> None:
        self.db.add_all(
            MockTestAttempt(
                learner_id=learner.id,
                correct_answers=right,
                total_questions=10,
                passed=right >= 6,
                attempted_at=self.now - timedelta(days=2 * (len(correct) - index)),
            )
            for index, right in enumerate(correct)
        )

    def licence(
        self,
        enrollment: Enrollment,
        vehicle: Vehicle,
        issued_days_ago: int,
        status: RtoStatus,
        test: Reservation | None = None,
    ) -> RtoCase:
        issued = self.today - timedelta(days=issued_days_ago)
        self.db.get_one(Learner, enrollment.learner_id).has_learner_licence = True
        case = RtoCase(
            enrollment_id=enrollment.id,
            status=status,
            ll_issue_date=issued,
            ll_eligibility_date=calculate_licence_eligibility_date(issued),
            ll_expiry_date=resolve_licence_expiry_date(issued),
            ll_verified_by=self.officer.id,
            assigned_practice_vehicle_id=vehicle.id,
            rto_duty_reservation_id=test.id if test else None,
        )
        self.db.add(case)
        self.db.flush()
        if status in (RtoStatus.PASSED, RtoStatus.FAILED):
            # The owner's pass rate is counted from these rows.
            record(
                self.db,
                self.officer,
                "rto_case.result_recorded",
                case,
                {"passed": status is RtoStatus.PASSED, "reservation_id": str(test.id)},
            )
        return case

    def rto_test(self, learner: Learner, vehicle: Vehicle, day: int) -> Reservation:
        return self.reserve(
            ReservationType.RTO_DUTY, learner, self.at(day, "10:00"), 60, vehicle
        )

    def bill(
        self,
        enrollment: Enrollment,
        days_ago: int,
        *payments: tuple[int, PaymentMethod],
        licence_fee: int = 0,
    ) -> list[Payment]:
        issued_at = self.at(-days_ago, "11:00")
        invoice = Invoice(
            enrollment_id=enrollment.id,
            invoice_number=_invoice_number(self.db, issued_at.date()),
            school_fee_amount=enrollment.agreed_price,
            gst_amount=enrollment.agreed_price * settings.gst_rate_percent / 100,
            govt_licence_fee_amount=licence_fee,
            issued_at=issued_at,
        )
        self.db.add(invoice)
        self.db.flush()
        record(self.db, self.officer, "invoice.issued", invoice)
        rows = []
        for number, (amount, method) in enumerate(payments):
            payment = Payment(
                enrollment_id=enrollment.id,
                amount=Decimal(amount),
                method=method,
                reference=None
                if method is PaymentMethod.CASH
                else f"DEMO-{invoice.invoice_number[-4:]}-{number + 1}",
                idempotency_key=f"demo:{uuid4()}",
                received_by_user_id=self.officer.id,
                paid_at=min(issued_at + timedelta(days=7 * number), self.now),
            )
            self.db.add(payment)
            self.db.flush()
            record(self.db, self.officer, "payment.received", payment,
                   {"amount": str(amount), "method": method})  # fmt: skip
            rows.append(payment)
        return rows


def _people(db: Session, now: datetime) -> None:
    for phone, name in NAMES.items():
        db.scalars(select(User).where(User.phone == phone)).one().full_name = name
        if learner := db.scalar(select(Learner).where(Learner.phone == phone)):
            learner.full_name = name
    for phone, name, code, pickup in MORE_LEARNERS:
        user = User(full_name=name, phone=phone, role=UserRole.LEARNER)
        db.add(user)
        db.flush()
        learner = Learner(
            user_id=user.id,
            full_name=name,
            phone=phone,
            vehicle_pref=VehicleType.CAR,
            pickup_location=pickup,
            status=LearnerStatus.ENROLLED,
        )
        db.add(learner)
        db.flush()
        package = db.scalars(select(Package).where(Package.code == code)).one()
        db.add(new_enrollment(learner.id, package))
    parent = User(full_name=PARENT[1], phone=PARENT[0], role=UserRole.PARENT)
    db.add(parent)
    db.flush()
    child = db.scalars(select(Learner).where(Learner.phone == "+910000000201")).one()
    db.add(
        ParentLearnerLink(
            parent_user_id=parent.id,
            learner_id=child.id,
            consent_granted_by_learner=True,
            consent_timestamp=now,
        )
    )
    db.flush()


def stage(db: Session, now: datetime | None = None) -> list[str]:
    """Adds everything. Returns what the presenter needs to know."""
    now = now or datetime.now(UTC)
    seed_packages(db)
    seed_sample_fleet(db)
    seed_sample_learners(db)
    seed_sample_theory(db)
    _people(db, now)
    demo = Demo(db, now)
    cash, upi, card = PaymentMethod.CASH, PaymentMethod.UPI, PaymentMethod.CARD

    def joined(phone: str, days_ago: int) -> tuple[Learner, Enrollment | None]:
        learner, enrollment = demo.learner(phone)
        learner.created_at = now - timedelta(days=days_ago)
        if enrollment:
            enrollment.created_at = learner.created_at
        return learner, enrollment

    # Passed at the first try, course finished.
    kavya, course = joined("+910000000207", 75)
    car = demo.vehicle("Car 5")
    demo.taught(kavya, course, car, -45, 20, (2, 5), "09:00")
    demo.simulator(kavya, course, -40, -35, -30, -25)
    demo.mock_tests(kavya, 8, 9, 10)
    demo.licence(course, car, 70, RtoStatus.PASSED, demo.rto_test(kavya, car, -6))
    demo.bill(course, 60, (8000, card), (5390, upi), licence_fee=1000)

    # Finished and signed off: can share a passport. The office still has to record
    # the result of a past test.
    rohan, course = joined("+910000000202", 60)
    car = demo.vehicle("Car 2")
    last = demo.taught(rohan, course, car, -36, 20, (2, 5), "16:00")
    demo.simulator(rohan, course, -33, -28, -23, -18)
    demo.mock_tests(rohan, 7, 9, 9)
    sign_off(db, demo.instructor_user(last), course.id, "Confident and careful driver.")
    demo.licence(course, car, 55, RtoStatus.TEST_BOOKED, demo.rto_test(rohan, car, -3))
    demo.bill(course, 12, (9000, upi), (4390, cash), licence_fee=1000)

    # Failed once, with a refund. Learns in Car 7, the car of the breakdown.
    imran, course = joined("+910000000208", 50)
    seven = demo.vehicle("Car 7")
    demo.taught(imran, course, seven, -30, 12, (1, 3), "11:00")
    demo.simulator(imran, course, -27)
    demo.mock_tests(imran, 4, 5, 6)
    demo.licence(course, seven, 48, RtoStatus.FAILED, demo.rto_test(imran, seven, -5))
    (payment,) = demo.bill(course, 18, (8850, card))
    refund = PaymentAdjustment(
        adjusts_payment_id=payment.id,
        amount=Decimal(-500),
        reason="Goodwill refund for a lesson moved by the school",
        idempotency_key=f"demo:{uuid4()}",
        created_by_user_id=demo.officer.id,
        created_at=demo.at(-9, "11:00"),
    )
    db.add(refund)
    db.flush()
    record(db, demo.officer, "payment.adjusted", refund, {"amount": "-500"})
    demo.lesson(imran, course, seven, demo.at(1, "11:00"))
    demo.lesson(imran, course, seven, demo.at(2, "11:00"))

    # In the middle of the course, with a parent. The licence is in its 30-day wait.
    ananya, ananya_course = joined("+910000000201", 25)
    ananya_car = demo.vehicle("Car 1")
    last = demo.taught(
        ananya, ananya_course, ananya_car, -14, 8, (2, 4), "09:00", scored=False
    )
    unscored = demo.instructor_user(last)
    demo.simulator(ananya, ananya_course, -10, -4)
    demo.mock_tests(ananya, 5, 7, 8)
    demo.licence(ananya_course, ananya_car, 12, RtoStatus.WAITING)
    demo.bill(ananya_course, 14, (5000, upi))
    demo.lesson(ananya, ananya_course, ananya_car, demo.at(1, "09:00"))
    demo.lesson(ananya, ananya_course, ananya_car, demo.at(3, "17:00"))

    # The wait is over: a test can be booked.
    meera, course = joined("+910000000203", 18)
    scooter = demo.vehicle("Scooter 3")
    demo.taught(meera, course, scooter, -12, 6, (3, 5), "17:00")
    demo.mock_tests(meera, 8, 8, 9)
    demo.licence(course, scooter, 45, RtoStatus.ELIGIBLE)
    demo.bill(course, 9, (1500, cash))
    demo.lesson(meera, course, scooter, demo.at(1, "17:00"))

    # Nothing billed yet, for the payment demo.
    vikram, vikram_course = joined("+910000000204", 2)

    # A trial and a new enquiry.
    arjun, _ = joined("+910000000205", 5)
    arjun.status = LearnerStatus.TRIAL
    demo.lesson(arjun, None, demo.vehicle("Car 4"), demo.at(1, "10:00"))
    sneha, _ = joined("+910000000206", 0)
    db.add_all(
        FollowUpLog(learner_id=sneha.id, step=step, due_at=now + delay)
        for step, delay in FOLLOW_UP_DELAYS.items()
    )

    notes = [f"Lesson to score: log in as {unscored.full_name} {unscored.phone}"]
    soon = now.replace(second=0, microsecond=0)
    begun, upcoming = soon - 10 * MINUTE, soon + 10 * MINUTE
    lesson, trip = demo.lesson(vikram, vikram_course, seven, begun)
    if trip.start_at == begun:
        demo.prove(lesson, trip, ProofPhase.START, begun)
        _, next_trip = demo.lesson(ananya, ananya_course, ananya_car, upcoming)
        if next_trip.start_at == upcoming:
            teacher = demo.instructor_user(next_trip)
            notes.append(
                f"Lesson code: {ananya.full_name} {ananya.phone} shows it,"
                f" {teacher.full_name} {teacher.phone} enters it"
            )
    else:
        notes.append("No lesson is on now: the school is closed. Codes need one.")
    driver = demo.instructor_user(trip)
    notes.append(
        f"Car 7 breakdown SOS: {driver.full_name} {driver.phone},"
        f" next trip {trip.start_at.astimezone(SCHOOL_TIMEZONE):%a %d %b %H:%M}"
    )

    _running_costs(db, demo)
    return notes


def _running_costs(db: Session, demo: Demo) -> None:
    """Fuel, a service and an old, repaired breakdown, for the cost per km."""
    for name in ("Car 1", "Car 2", "Car 5", "Car 7", "Scooter 3"):
        vehicle = demo.vehicle(name)
        is_car = vehicle.vehicle_type is VehicleType.CAR
        db.add_all(
            FuelLog(
                vehicle_id=vehicle.id,
                filled_at=demo.at(-days_ago, "08:00"),
                litres=20 if is_car else 4,
                cost=2100 if is_car else 420,
                odometer_km=vehicle.odometer_km - km_ago,
            )
            for days_ago, km_ago in ((15, 180), (2, 5))
        )
    car = demo.vehicle("Car 2")
    db.add(
        VehicleMaintenanceLog(
            vehicle_id=car.id,
            service_date=demo.today - timedelta(days=10),
            description="Regular service, oil and filters",
            odometer_km=car.odometer_km - 60,
            cost=3200,
        )
    )
    db.add(
        BreakdownIncident(
            vehicle_id=demo.vehicle("Car 3").id,
            reported_by_user_id=demo.user("+910000000002").id,
            occurred_at=demo.at(-9, "12:00"),
            location="Near Swargate, Pune",
            description="Flat tyre",
            resolved_at=demo.at(-9, "15:00"),
        )
    )
    db.flush()


if __name__ == "__main__":
    if settings.environment != "development":
        raise SystemExit("Demo data only runs when ENVIRONMENT is development.")
    with SessionLocal.begin() as session:
        if session.scalar(select(Learner.id).limit(1)):
            raise SystemExit("This database is in use. Start with an empty one.")
        print("\n".join(stage(session)))
