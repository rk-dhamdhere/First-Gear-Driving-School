import os
from collections.abc import Iterator
from itertools import count
from pathlib import Path

import pytest
from sqlalchemy.engine import make_url

# Set before the app is imported. Never the configured database: the tests commit and drop.
TEST_DATABASE = "firstgear_test"
SERVER_URL = make_url(
    os.environ.get(
        "DATABASE_URL", "postgresql+psycopg://postgres:password@localhost:5432/firstgear"
    )
)
os.environ["DATABASE_URL"] = SERVER_URL.set(database=TEST_DATABASE).render_as_string(
    hide_password=False
)
os.environ["JWT_SECRET"] = "test-only-secret-that-is-long-enough"
os.environ["N8N_WEBHOOK_SECRET"] = "test-webhook-secret-test-webhook-sec"
os.environ["N8N_SERVICE_API_KEY"] = "test-service-key-test-service-key-te"
# Nothing listens here, so no test can reach a real n8n.
os.environ["N8N_WEBHOOK_URL"] = "http://127.0.0.1:9/"
os.environ["S3_ENDPOINT_URL"] = "http://storage.test"
os.environ["S3_ACCESS_KEY"] = "test"
os.environ["S3_SECRET_KEY"] = "test"

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.exc import OperationalError  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.db.seed import seed_packages  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Learner, User  # noqa: E402
from app.models.identity import UserRole  # noqa: E402
from app.services.auth import create_access_token  # noqa: E402

BACKEND = Path(__file__).parent.parent
_numbers = count(1)


def new_phone() -> str:
    # Not +9100..., which the sample fleet uses.
    return f"+9101{next(_numbers):08}"


@pytest.fixture(scope="module")
def database() -> Iterator[None]:
    """A new database per test file, built by the migrations and dropped afterwards."""
    server = create_engine(
        SERVER_URL.set(database="postgres"), isolation_level="AUTOCOMMIT"
    )
    drop = text(f"DROP DATABASE IF EXISTS {TEST_DATABASE} WITH (FORCE)")
    try:
        connection = server.connect()
    except OperationalError:
        pytest.skip("PostgreSQL is not reachable")
    with connection:
        connection.execute(drop)
        connection.execute(text(f"CREATE DATABASE {TEST_DATABASE}"))
        config = Config(BACKEND / "alembic.ini")
        config.set_main_option("script_location", str(BACKEND / "alembic"))
        command.upgrade(config, "head")
        with SessionLocal.begin() as session:
            seed_packages(session)
        yield
        engine.dispose()
        connection.execute(drop)
    server.dispose()


@pytest.fixture
def db(database: None) -> Iterator[Session]:
    """Rolled back at the end, except for what a test commits."""
    with SessionLocal() as session:
        yield session


@pytest.fixture
def api(database: None) -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client


def add_user(db: Session, role: UserRole) -> User:
    phone = new_phone()
    user = User(
        full_name=f"Test {role}", phone=phone, email=f"{phone}@example.com", role=role
    )
    db.add(user)
    db.commit()
    return user


def add_learner(db: Session, user: User | None = None) -> Learner:
    phone = new_phone()
    learner = Learner(
        full_name="Asha",
        phone=phone,
        email=f"{phone}@example.com",
        user_id=user.id if user else None,
    )
    db.add(learner)
    db.commit()
    return learner


def auth(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user)}"}


@pytest.fixture
def officer(db: Session) -> dict[str, str]:
    return auth(add_user(db, UserRole.OFFICER))
