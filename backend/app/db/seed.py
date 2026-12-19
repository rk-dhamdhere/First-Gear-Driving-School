"""Add the FirstGear packages. Safe to repeat: python -m app.db.seed"""

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models import Package
from app.models.onboarding import VehicleType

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


def seed_packages(db: Session) -> int:
    """Return how many were added. Existing rows keep any edits made by the owner."""
    added = db.scalars(
        insert(Package)
        .values(PACKAGES)
        .on_conflict_do_nothing(index_elements=["code"])
        .returning(Package.id)
    )
    return len(added.all())


if __name__ == "__main__":
    with SessionLocal.begin() as session:
        count = seed_packages(session)
    print(f"Packages added: {count}, already present: {len(PACKAGES) - count}")
