from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.core.config import Settings
from app.db.session import get_db
from app.main import app


class FakeSession:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error

    def execute(self, statement: object) -> object:
        if self.error is not None:
            raise self.error
        return 1


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def test_application_starts_and_documentation_is_available(
    client: TestClient,
) -> None:
    assert client.get("/openapi.json").status_code == 200
    assert client.get("/docs").status_code == 200
    assert client.get("/redoc").status_code == 200


def test_settings_load_from_dotenv_file(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    (tmp_path / ".env").write_text(
        "APP_NAME=FirstGear Test API\n"
        "DATABASE_URL=postgresql+psycopg://postgres:password@localhost:5432/firstgear\n",
        encoding="utf-8",
    )
    monkeypatch.chdir(tmp_path)

    loaded_settings = Settings()

    assert loaded_settings.app_name == "FirstGear Test API"
    assert loaded_settings.database_url.startswith("postgresql+psycopg://")


def test_health_endpoint_returns_service_status(client: TestClient) -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "service": "FirstGear API",
        "version": "1.0.0",
    }


def test_database_health_endpoint_succeeds_with_mocked_session(
    client: TestClient,
) -> None:
    app.dependency_overrides[get_db] = lambda: FakeSession()

    response = client.get("/api/v1/health/db")

    assert response.status_code == 200
    assert response.json() == {"status": "healthy", "database": "connected"}


def test_database_health_endpoint_hides_failure_details(
    client: TestClient,
    caplog: pytest.LogCaptureFixture,
) -> None:
    database_error = OperationalError(
        "SELECT 1",
        {},
        Exception(
            "connection failed: postgresql+psycopg://postgres:secret@localhost/firstgear"
        ),
    )
    app.dependency_overrides[get_db] = lambda: FakeSession(database_error)

    response = client.get("/api/v1/health/db")

    assert response.status_code == 503
    assert response.json() == {
        "success": False,
        "message": "Database is unavailable.",
    }
    assert "secret" not in response.text
    assert "secret" not in caplog.text
