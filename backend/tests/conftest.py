import os
from collections.abc import Iterator

import pytest
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+psycopg://postgres:password@localhost:5432/firstgear",
)
# Assigned, not defaulted: tests must never use the real secrets.
os.environ["JWT_SECRET"] = "test-jwt-secret-test-jwt-secret-test"
os.environ["N8N_WEBHOOK_SECRET"] = "test-webhook-secret-test-webhook-sec"
os.environ["N8N_SERVICE_API_KEY"] = "test-service-key-test-service-key-te"


@pytest.fixture
def db() -> Iterator[Session]:
    """Undoes everything at the end, even what the code under test commits."""
    from app.db.session import engine  # after the settings above

    try:
        connection = engine.connect()
    except OperationalError:
        pytest.skip("PostgreSQL is not reachable")
    with connection:
        transaction = connection.begin()
        with Session(
            connection,
            join_transaction_mode="create_savepoint",
            autoflush=False,
            expire_on_commit=False,
        ) as session:
            yield session
        transaction.rollback()
