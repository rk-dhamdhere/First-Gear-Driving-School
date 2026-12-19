"""Run against a migrated PostgreSQL; skipped when none is reachable."""

from collections.abc import Iterator

import pytest
from sqlalchemy import func, select, text, update
from sqlalchemy.exc import DBAPIError, OperationalError
from sqlalchemy.orm import Session

from app.db.seed import PACKAGES, seed_packages
from app.db.session import engine
from app.models import Enrollment, Learner, Package


@pytest.fixture
def db() -> Iterator[Session]:
    try:
        connection = engine.connect()
    except OperationalError:
        pytest.skip("PostgreSQL is not reachable")
    with connection, Session(connection) as session:
        yield session
        session.rollback()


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
        Enrollment(
            learner_id=sibling.id,
            package_id=package.id,
            lesson_quota=package.lesson_quota,
            lesson_duration_min=package.lesson_duration_min,
            simulator_quota=package.simulator_quota,
            agreed_price=package.price,
            extra_lesson_rate=None,
            allow_late_cancel_deduction=package.allow_late_cancel_deduction,
        )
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
