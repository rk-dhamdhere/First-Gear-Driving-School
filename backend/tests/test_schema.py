"""Constraints and seeds, against a real PostgreSQL."""

from datetime import UTC, datetime, time, timedelta
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import func, select, text, update
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.db.seed import (
    LEARNERS,
    PACKAGES,
    QUESTIONS,
    seed_packages,
    seed_sample_fleet,
    seed_sample_learners,
    seed_sample_theory,
)
from app.models import (
    Enrollment,
    Instructor,
    Learner,
    Lesson,
    OutboxEvent,
    Package,
    Reservation,
    Simulator,
    TheoryExamQuestion,
    Vehicle,
)
from app.models.scheduling import ReservationType
from app.models.training import LessonType, SessionStatus
from app.services.learners import new_enrollment


def test_seed_is_idempotent_and_keeps_owner_edits(db: Session) -> None:
    seed_packages(db)
    db.execute(update(Package).where(Package.code == "REFRESHER").values(price=999))

    assert seed_packages(db) == 0

    codes = [package["code"] for package in PACKAGES]
    count = select(func.count()).where(Package.code.in_(codes))
    assert db.scalar(count) == 4
    assert db.scalar(select(Package.price).where(Package.code == "REFRESHER")) == 999


def test_siblings_share_a_phone_and_enroll_without_an_extra_lesson_rate(
    db: Session,
) -> None:
    seed_packages(db)
    package = db.scalars(select(Package).where(Package.code == "TWO_WHEELER")).one()
    siblings = [Learner(full_name=n, phone="+919800000001") for n in ("Asha", "Ravi")]
    db.add_all(siblings)
    db.flush()
    db.add_all(
        new_enrollment(sibling.id, package)
        for sibling in siblings
    )

    db.flush()


@pytest.mark.parametrize(
    "statement",
    [
        "UPDATE audit_events SET action = 'changed'",
        "DELETE FROM audit_events",
        "TRUNCATE audit_events",
    ],
)
def test_audit_events_are_append_only(db: Session, statement: str) -> None:
    db.execute(
        text(
            "INSERT INTO audit_events (action, entity_type, entity_id)"
            " VALUES ('test', 'test', gen_random_uuid())"
        )
    )

    with pytest.raises(DBAPIError, match="append-only"):
        db.execute(text(statement))


START = datetime(2030, 1, 7, 7, 0, tzinfo=UTC)
LESSON_LENGTH = timedelta(minutes=45)


@pytest.fixture
def fleet(db: Session) -> dict[str, list[UUID]]:
    """Two of each resource, so a test can vary one and keep the others free."""
    seed_sample_fleet(db)
    return {
        "vehicle_id": list(db.scalars(select(Vehicle.id).limit(2))),
        "instructor_id": list(db.scalars(select(Instructor.id).limit(2))),
        "simulator_id": list(db.scalars(select(Simulator.id).limit(2))),
    }


def reserve(
    db: Session, kind: str, start: datetime = START, **fields: Any
) -> Reservation:
    reservation = Reservation(
        reservation_type=ReservationType(kind),
        start_at=start,
        end_at=start + LESSON_LENGTH,
        **fields,
    )
    db.add(reservation)
    db.flush()
    return reservation


def test_sample_fleet_seed_is_idempotent(db: Session) -> None:
    seed_sample_fleet(db)

    assert seed_sample_fleet(db) == 0


def test_sample_learners_and_theory_seeds_are_idempotent(db: Session) -> None:
    seed_packages(db)

    assert seed_sample_learners(db) == len(LEARNERS)
    assert seed_sample_theory(db) == len(QUESTIONS)
    assert (seed_sample_learners(db), seed_sample_theory(db)) == (0, 0)
    linked = select(func.count()).select_from(TheoryExamQuestion)
    assert db.scalar(linked) == len(QUESTIONS)


# (resource under test, first booking, second booking); each pair shares only that resource.
OVERLAPS = [
    ("vehicle_id", ("LESSON", {"instructor_id": 0}), ("LESSON", {"instructor_id": 1})),
    ("vehicle_id", ("RTO_DUTY", {"instructor_id": 0}), ("MAINTENANCE", {})),
    ("instructor_id", ("LESSON", {"vehicle_id": 0}), ("LESSON", {"vehicle_id": 1})),
    ("instructor_id", ("RTO_DUTY", {"vehicle_id": 0}), ("INSTRUCTOR_OFF", {})),
    ("simulator_id", ("SIMULATOR", {}), ("SIMULATOR", {})),
    ("simulator_id", ("SIMULATOR", {}), ("MAINTENANCE", {})),
]


@pytest.mark.parametrize(("resource", "first", "second"), OVERLAPS)
@pytest.mark.parametrize("shift_min", [-44, 0, 44])
def test_overlapping_reservations_are_rejected(
    db: Session,
    fleet: dict[str, list[UUID]],
    resource: str,
    first: tuple[str, dict[str, int]],
    second: tuple[str, dict[str, int]],
    shift_min: int,
) -> None:
    def book(booking: tuple[str, dict[str, int]], start: datetime) -> None:
        kind, others = booking
        ids = {name: fleet[name][index] for name, index in others.items()}
        reserve(db, kind, start, **ids, **{resource: fleet[resource][0]})

    book(first, START)

    with pytest.raises(IntegrityError, match=f"ex_reservations_{resource}_overlap"):
        book(second, START + timedelta(minutes=shift_min))


@pytest.mark.parametrize(("resource", "first", "second"), OVERLAPS)
def test_back_to_back_reservations_are_allowed(
    db: Session,
    fleet: dict[str, list[UUID]],
    resource: str,
    first: tuple[str, dict[str, int]],
    second: tuple[str, dict[str, int]],
) -> None:
    for (kind, others), start in (
        (first, START),
        (second, START + LESSON_LENGTH),
        (second, START - LESSON_LENGTH),
    ):
        ids = {name: fleet[name][index] for name, index in others.items()}
        reserve(db, kind, start, **ids, **{resource: fleet[resource][0]})


def test_travel_buffer_blocks_the_next_slot_until_it_ends(
    db: Session, fleet: dict[str, list[UUID]]
) -> None:
    car_and_instructor = {
        name: fleet[name][0] for name in ("vehicle_id", "instructor_id")
    }
    reserve(db, "LESSON", travel_buffer_min=15, **car_and_instructor)

    with pytest.raises(IntegrityError, match="overlap"), db.begin_nested():
        reserve(
            db, "LESSON", START + timedelta(minutes=59), **car_and_instructor
        )
    reserve(db, "LESSON", START + timedelta(minutes=60), **car_and_instructor)


def test_cancelled_reservation_frees_the_slot_and_cannot_retake_it(
    db: Session, fleet: dict[str, list[UUID]]
) -> None:
    simulator = fleet["simulator_id"][0]
    cancelled = reserve(db, "SIMULATOR", simulator_id=simulator)
    cancelled.is_active = False
    db.flush()
    reserve(db, "SIMULATOR", simulator_id=simulator)

    cancelled.is_active = True
    with pytest.raises(IntegrityError, match="ex_reservations_simulator_id_overlap"):
        db.flush()


def test_lesson_reservation_needs_a_vehicle_and_an_instructor(
    db: Session, fleet: dict[str, list[UUID]]
) -> None:
    with pytest.raises(IntegrityError, match="resources_match_type"):
        reserve(db, "LESSON", vehicle_id=fleet["vehicle_id"][0])


def enroll(db: Session, name: str) -> Enrollment:
    seed_packages(db)
    package = db.scalars(select(Package).where(Package.code == "CAR_LEARNER")).one()
    learner = Learner(full_name=name, phone="+910000000999")
    db.add(learner)
    db.flush()
    enrollment = new_enrollment(learner.id, package)
    db.add(enrollment)
    db.flush()
    return enrollment


def test_lesson_cannot_use_another_learners_enrollment(
    db: Session, fleet: dict[str, list[UUID]]
) -> None:
    asha, ravi = enroll(db, "Asha"), enroll(db, "Ravi")
    reservation = reserve(
        db,
        "LESSON",
        vehicle_id=fleet["vehicle_id"][0],
        instructor_id=fleet["instructor_id"][0],
    )
    db.add(
        Lesson(
            reservation_id=reservation.id,
            learner_id=asha.learner_id,
            enrollment_id=ravi.id,
            lesson_type=LessonType.COURSE,
        )
    )

    with pytest.raises(IntegrityError, match="fk_lessons_enrollment_id_learner_id"):
        db.flush()


@pytest.mark.parametrize("table", ["payments", "payment_adjustments"])
@pytest.mark.parametrize(
    "statement", ["UPDATE {} SET amount = 1", "DELETE FROM {}", "TRUNCATE {} CASCADE"]
)
def test_payment_ledger_is_append_only(
    db: Session, table: str, statement: str
) -> None:
    with pytest.raises(DBAPIError, match="append-only"):
        db.execute(text(statement.format(table)))


@pytest.mark.parametrize("clock", ["01:30", "12:00"])
def test_demo_data_follows_the_rules_and_queues_no_messages(
    db: Session, clock: str
) -> None:
    from app.db.demo import stage
    from app.services.automation import SCHOOL_TIMEZONE

    before = db.scalar(select(func.count()).select_from(OutboxEvent))
    today = datetime.now(SCHOOL_TIMEZONE).date()
    now = datetime.combine(today, time.fromisoformat(clock), SCHOOL_TIMEZONE)

    notes = stage(db, now)

    assert db.scalar(select(func.count()).select_from(OutboxEvent)) == before
    live = db.scalar(
        select(func.count())
        .select_from(Lesson)
        .where(Lesson.status == SessionStatus.IN_PROGRESS)
    )
    assert bool(live) == (clock == "12:00"), notes
    db.rollback()
