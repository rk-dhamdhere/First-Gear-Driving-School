"""Add the FirstGear packages, plus sample data in development.

Safe to repeat: python -m app.db.seed
"""

from datetime import date, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.base import Base
from app.db.session import SessionLocal
from app.models import (
    Instructor,
    Learner,
    Package,
    Simulator,
    TheoryExam,
    TheoryExamQuestion,
    TheoryQuestion,
    User,
    Vehicle,
)
from app.models.identity import UserRole
from app.models.onboarding import LearnerStatus, VehicleType
from app.models.scheduling import Gender, ShiftType
from app.services.learners import new_enrollment

PACKAGES = [
    {
        "code": "TWO_WHEELER",
        "name": "Two-Wheeler",
        "vehicle_type": VehicleType.SCOOTER,
        "price": 3500,
        "lesson_quota": 10,
        "lesson_duration_min": 30,
        "simulator_quota": 0,
        "extra_lesson_rate": None,
        "allow_late_cancel_deduction": False,
        "includes_road_signs": True,
        "includes_theory_classes": False,
        "includes_home_pickup": False,
        "includes_licence_help": False,
    },
    {
        "code": "CAR_LEARNER",
        "name": "Car Learner",
        "vehicle_type": VehicleType.CAR,
        "price": 7500,
        "lesson_quota": 20,
        "lesson_duration_min": 45,
        "simulator_quota": 4,
        "extra_lesson_rate": 450,
        "allow_late_cancel_deduction": True,
        "includes_road_signs": True,
        "includes_theory_classes": True,
        "includes_home_pickup": True,
        "includes_licence_help": False,
    },
    {
        "code": "CAR_LICENCE",
        "name": "Car + Licence",
        "vehicle_type": VehicleType.CAR,
        "price": 10500,
        "lesson_quota": 20,
        "lesson_duration_min": 45,
        "simulator_quota": 4,
        "extra_lesson_rate": 450,
        "allow_late_cancel_deduction": True,
        "includes_road_signs": True,
        "includes_theory_classes": True,
        "includes_home_pickup": True,
        "includes_licence_help": True,
    },
    {
        "code": "REFRESHER",
        "name": "Refresher",
        "vehicle_type": None,
        "price": 700,
        "lesson_quota": 1,
        "lesson_duration_min": 60,
        "simulator_quota": 0,
        "extra_lesson_rate": 700,
        "allow_late_cancel_deduction": False,
        "includes_road_signs": False,
        "includes_theory_classes": False,
        "includes_home_pickup": False,
        "includes_licence_help": False,
    },
]


SIMULATORS = [{"name": "Simulator 1"}, {"name": "Simulator 2"}]

# name, gender, hourly rate, shift, days off (ISO weekdays, staggered)
INSTRUCTORS = [
    ("Sample Instructor 1", Gender.FEMALE, 250, ShiftType.MORNING, [1, 2]),
    ("Sample Instructor 2", Gender.MALE, 250, ShiftType.MORNING, [2, 3]),
    ("Sample Instructor 3", Gender.MALE, 220, ShiftType.MORNING, [3, 4]),
    ("Sample Instructor 4", Gender.FEMALE, 220, ShiftType.EVENING, [4, 5]),
    ("Sample Instructor 5", Gender.MALE, 220, ShiftType.EVENING, [5, 6]),
    ("Sample Instructor 6", Gender.MALE, 240, ShiftType.EVENING, [6, 7]),
    ("Sample Instructor 7", Gender.FEMALE, 240, ShiftType.SPLIT, [1, 7]),
    ("Sample Instructor 8", Gender.MALE, 240, ShiftType.SPLIT, [1, 4]),
    ("Sample Instructor 9", Gender.MALE, 260, ShiftType.SPLIT, [2, 5]),
    ("Sample Instructor 10", Gender.MALE, 260, ShiftType.SPLIT, [3, 6]),
]


# name, pickup point, package (None for an enquiry), vehicle, wants a woman instructor
LEARNERS = [
    ("Sample Learner 1", "Kothrud Depot, Pune", "CAR_LEARNER", VehicleType.CAR, True),
    ("Sample Learner 2", "Baner Road, Pune", "CAR_LICENCE", VehicleType.CAR, False),
    ("Sample Learner 3", "FC Road, Pune", "TWO_WHEELER", VehicleType.SCOOTER, True),
    ("Sample Learner 4", "Viman Nagar, Pune", "REFRESHER", VehicleType.CAR, False),
    ("Sample Learner 5", "Hadapsar, Pune", None, VehicleType.CAR, False),
    ("Sample Learner 6", "Aundh, Pune", None, VehicleType.SCOOTER, True),
]

THEORY_EXAM = "Sample practice test"
# topic, question, options, position of the right one
QUESTIONS = [
    ("Road signs", "What does a red eight-sided sign mean?",
     ["Slow down", "Stop", "Give way", "No parking"], 1),
    ("Road signs", "What does a red-bordered triangle pointing up usually show?",
     ["A warning", "An order", "A parking place", "A hospital"], 0),
    ("Road signs", "What does a round blue sign with a white arrow mean?",
     ["No entry", "A warning of a bend", "You must go that way", "A one-day rule"], 2),
    ("Traffic lights", "What must you do at a steady red light?",
     ["Stop before the stop line", "Go if the road is clear", "Sound the horn",
      "Speed up"], 0),
    ("Traffic lights", "What does a steady amber light after green tell you?",
     ["Speed up", "Stop if you safely can", "Turn left only", "Nothing"], 1),
    ("Right of way", "An ambulance with its siren on is behind you. What do you do?",
     ["Race ahead of it", "Stop in the middle", "Move aside and let it pass",
      "Ignore it"], 2),
    ("Right of way", "Who goes first at a zebra crossing without lights?",
     ["The faster vehicle", "The pedestrian on the crossing", "The larger vehicle",
      "The vehicle on the left"], 1),
    ("Safety", "On which side of the road do vehicles keep in India?",
     ["Left", "Right", "Either", "The middle"], 0),
    ("Safety", "Who must wear a seat belt in the front of a car?",
     ["Only the driver", "Only the passenger", "Nobody in a city",
      "The driver and the passenger"], 3),
    ("Safety", "May you hold a phone to your ear while you drive?",
     ["Yes, at low speed", "Yes, at night", "No", "Yes, for short calls"], 2),
]  # fmt: skip


def _sample_vehicle(
    kind: VehicleType, number: int, model: str, today: date
) -> dict[str, Any]:
    is_car = kind is VehicleType.CAR
    return {
        "name": f"{'Car' if is_car else 'Scooter'} {number}",
        # Not a valid plate, so it cannot match a real vehicle.
        "registration_number": f"SAMPLE-{'CAR' if is_car else 'SCO'}-{number:02}",
        "vehicle_type": kind,
        "model": model,
        "is_dual_control": is_car,
        "insurance_due_date": today + timedelta(days=30 * number),
        "puc_due_date": today + timedelta(days=15 * number),
        "service_due_date": today + timedelta(days=10 * number),
        "odometer_km": 4000 * number,
    }


def _insert_new(
    db: Session, model: type[Base], rows: list[dict[str, Any]], key: str
) -> int:
    """Return how many were added. Existing rows keep any edits made by the owner."""
    added = db.scalars(
        insert(model)
        .values(rows)
        .on_conflict_do_nothing(index_elements=[key])
        .returning(model.id)
    )
    return len(added.all())


def seed_packages(db: Session) -> int:
    return _insert_new(db, Package, PACKAGES, "code")


def seed_sample_fleet(db: Session) -> int:
    """Made-up data for local testing: 12 cars, 6 scooters, 2 simulators, 10 instructors, 2 office logins."""
    today = date.today()
    cars = ["Maruti Suzuki Swift", "Hyundai Grand i10 Nios", "Maruti Suzuki WagonR"]
    vehicles = [
        _sample_vehicle(VehicleType.CAR, n, cars[n % 3], today) for n in range(1, 13)
    ] + [
        _sample_vehicle(VehicleType.SCOOTER, n, "Honda Activa", today)
        for n in range(1, 7)
    ]
    # Indian mobile numbers never start with 0, so no message can reach a real person.
    phones = [f"+910000000{n:03}" for n in range(1, len(INSTRUCTORS) + 1)]
    _insert_new(
        db,
        User,
        [
            {"full_name": row[0], "phone": phone, "role": UserRole.INSTRUCTOR}
            for row, phone in zip(INSTRUCTORS, phones, strict=True)
        ],
        "phone",
    )
    # Office logins, so the API can be used locally; nobody else can create the first one.
    _insert_new(
        db,
        User,
        [
            {"full_name": "Sample Owner", "phone": "+910000000101", "role": UserRole.OWNER},
            {"full_name": "Sample Officer", "phone": "+910000000102", "role": UserRole.OFFICER},
        ],
        "phone",
    )
    user_ids = dict(
        db.execute(select(User.phone, User.id).where(User.phone.in_(phones))).all()
    )
    instructors = [
        {
            "user_id": user_ids[phone],
            "gender": gender,
            "hourly_rate": rate,
            "shift_type": shift,
            "weekly_off_days": off_days,
        }
        for (_, gender, rate, shift, off_days), phone in zip(
            INSTRUCTORS, phones, strict=True
        )
    ]
    return (
        _insert_new(db, Vehicle, vehicles, "registration_number")
        + _insert_new(db, Simulator, SIMULATORS, "name")
        + _insert_new(db, Instructor, instructors, "user_id")
    )


def seed_sample_learners(db: Session) -> int:
    """Made-up learners with a login each, at pickup points in Pune. Seed packages first."""
    added = 0
    for number, (name, pickup, code, vehicle, wants_woman) in enumerate(LEARNERS, 1):
        # Never a real number: see seed_sample_fleet.
        phone = f"+910000000{200 + number}"
        user_id = db.scalar(
            insert(User)
            .values(full_name=name, phone=phone, role=UserRole.LEARNER)
            .on_conflict_do_nothing(index_elements=["phone"])
            .returning(User.id)
        )
        # A learner has no unique key, so the login decides whether they were added before.
        if user_id is None:
            continue
        learner = Learner(
            user_id=user_id,
            full_name=name,
            phone=phone,
            vehicle_pref=vehicle,
            wants_woman_instructor=wants_woman,
            pickup_location=pickup,
            status=LearnerStatus.ENROLLED if code else LearnerStatus.ENQUIRY,
        )
        db.add(learner)
        db.flush()
        if code:
            package = db.scalars(select(Package).where(Package.code == code)).one()
            db.add(new_enrollment(learner.id, package))
        added += 1
    db.flush()
    return added


def seed_sample_theory(db: Session) -> int:
    """A practice test made of sample questions. The school should replace them."""
    added = _insert_new(
        db,
        TheoryQuestion,
        [
            {"topic": topic, "question": text, "options": options, "correct_option": right}
            for topic, text, options, right in QUESTIONS
        ],
        "question",
    )
    exam_id = db.scalar(
        insert(TheoryExam)
        .values(title=THEORY_EXAM, duration_min=15, pass_percent=60)
        .on_conflict_do_nothing(index_elements=["title"])
        .returning(TheoryExam.id)
    )
    if exam_id is not None:
        ids = dict(
            db.execute(select(TheoryQuestion.question, TheoryQuestion.id)).all()
        )
        db.add_all(
            TheoryExamQuestion(exam_id=exam_id, question_id=ids[row[1]], position=n)
            for n, row in enumerate(QUESTIONS)
        )
        db.flush()
    return added


if __name__ == "__main__":
    with SessionLocal.begin() as session:
        count = seed_packages(session)
        print(f"Packages added: {count}, already present: {len(PACKAGES) - count}")
        if settings.environment == "development":
            print(f"Sample fleet rows added: {seed_sample_fleet(session)}")
            print(f"Sample learners added: {seed_sample_learners(session)}")
            print(f"Sample theory questions added: {seed_sample_theory(session)}")
