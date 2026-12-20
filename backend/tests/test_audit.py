"""The owner's read-only audit trail."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.identity import UserRole
from app.services.events import record
from tests.conftest import new_phone
from tests.test_automation import add_user, client, db, token  # noqa: F401

# ruff: noqa: F811  (pytest fixtures)

URL = "/api/v1/audit-events"


def test_owner_reads_the_trail_page_by_page(client: TestClient, db: Session) -> None:
    owner = add_user(db, UserRole.OWNER, new_phone())
    before = client.get(URL, headers=token(owner.id)).json()["total"]
    record(db, owner, "test.by_owner", owner, {"a": 1})
    record(db, None, "test.by_system", owner)
    db.flush()

    page = client.get(URL, headers=token(owner.id)).json()
    assert page["total"] == before + 2
    rows = {row["action"]: row for row in page["items"]}
    assert rows["test.by_owner"]["actor_name"] == owner.full_name
    assert rows["test.by_owner"]["details"] == {"a": 1}
    assert rows["test.by_system"]["actor_name"] is None

    first = client.get(URL, params={"limit": 1}, headers=token(owner.id)).json()
    second = client.get(
        URL, params={"limit": 1, "offset": 1}, headers=token(owner.id)
    ).json()
    assert first["items"][0]["id"] != second["items"][0]["id"]


def test_only_the_owner_may_read_it(client: TestClient, db: Session) -> None:
    for role in set(UserRole) - {UserRole.OWNER}:
        user = add_user(db, role, new_phone())
        assert client.get(URL, headers=token(user.id)).status_code == 403
    assert client.get(URL).status_code == 401
