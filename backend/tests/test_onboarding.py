from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.endpoints.documents import document_storage
from app.db.seed import seed_sample_fleet
from app.integrations.storage.local import LocalDocumentStorage
from app.main import app
from app.models import (
    AuditEvent,
    Enrollment,
    FollowUpLog,
    Instructor,
    Learner,
    Lesson,
    Notification,
    OutboxEvent,
    Package,
    ParentLearnerLink,
    Reservation,
    User,
    Vehicle,
)
from app.models.identity import UserRole
from app.models.onboarding import LearnerStatus
from app.models.scheduling import ReservationType
from app.models.training import LessonType
from tests.conftest import add_learner, add_user, auth, new_phone

LEARNERS = "/api/v1/learners"
PHOTO = {"document_type": "PHOTO", "content_type": "image/png", "size_bytes": 1000}


def car_package(db: Session) -> dict[str, str]:
    package = db.scalar(select(Package.id).where(Package.code == "CAR_LEARNER"))
    return {"package_id": str(package)}


def audited(db: Session, *entity_ids: str) -> list[str]:
    return sorted(
        db.scalars(select(AuditEvent.action).where(AuditEvent.entity_id.in_(entity_ids)))
    )


def messages(db: Session, **recipient: UUID) -> list[str]:
    """Templates queued for this learner or user."""
    return sorted(
        db.scalars(
            select(OutboxEvent.payload["template"].astext)
            .join(Notification, Notification.outbox_event_id == OutboxEvent.id)
            .filter_by(**recipient)
        )
    )


def test_enquiry_becomes_enrolled_without_re_entering_details(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    created = api.post(
        LEARNERS,
        json={"full_name": " Asha ", "phone": new_phone(), "email": "a@example.com"},
        headers=officer,
    )
    learner = created.json()
    url = f"{LEARNERS}/{learner['id']}"
    assert created.status_code == 201
    assert (learner["status"], learner["full_name"]) == ("ENQUIRY", "Asha")

    trial = api.patch(url, json={"status": "TRIAL"}, headers=officer)
    assert trial.json()["status"] == "TRIAL"
    enrollment = api.post(f"{url}/enrollments", json=car_package(db), headers=officer)

    assert enrollment.status_code == 201
    assert enrollment.json()["agreed_price"] == "7500.00"
    assert api.get(url, headers=officer).json() == learner | {"status": "ENROLLED"}
    for term in ("road_signs", "theory_classes", "home_pickup", "licence_help"):
        package = db.get_one(Package, UUID(car_package(db)["package_id"]))
        included = getattr(package, f"includes_{term}")
        assert enrollment.json()[f"includes_{term}"] is included
    assert audited(db, learner["id"], enrollment.json()["id"]) == [
        "enrollment.created",
        "learner.created",
        "learner.status_changed",
        "learner.status_changed",
    ]
    learner_id = UUID(learner["id"])
    assert messages(db, learner_id=learner_id) == ["enrolled"]
    follow_ups = select(FollowUpLog).where(FollowUpLog.learner_id == learner_id)
    assert len(db.scalars(follow_ups).all()) == 3


E, T, N, C = LearnerStatus


@pytest.mark.parametrize(
    ("old", "new", "status_code"),
    [
        (E, T, 200), (E, C, 200), (T, C, 200), (C, E, 200), (E, E, 200),
        (T, E, 409), (C, T, 409), (N, C, 409), (N, E, 409),
        # Only an enrollment makes a learner ENROLLED.
        (E, N, 409), (T, N, 409), (C, N, 409),
    ],
)  # fmt: skip
def test_learner_status_transitions(
    api: TestClient,
    db: Session,
    officer: dict[str, str],
    old: LearnerStatus,
    new: LearnerStatus,
    status_code: int,
) -> None:
    learner = add_learner(db)
    learner.status = old
    db.commit()

    response = api.patch(
        f"{LEARNERS}/{learner.id}", json={"status": new}, headers=officer
    )

    assert response.status_code == status_code
    db.refresh(learner)
    assert learner.status == (new if status_code == 200 else old)
    assert len(audited(db, str(learner.id))) == (status_code == 200 and old != new)


def test_patch_changes_only_what_was_sent(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    url = f"{LEARNERS}/{add_learner(db).id}"
    api.patch(url, json={"pickup_location": "Kothrud"}, headers=officer)

    changed = api.patch(url, json={"pickup_location": None}, headers=officer).json()

    assert (changed["pickup_location"], changed["full_name"]) == (None, "Asha")
    assert api.patch(url, json={"full_name": None}, headers=officer).status_code == 422


def test_enrollment_keeps_its_terms_when_the_package_changes(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    package = Package(
        code=str(uuid4()), name="Temp", price=1000, lesson_quota=5, lesson_duration_min=30
    )
    db.add(package)
    db.commit()
    url = f"{LEARNERS}/{add_learner(db).id}/enrollments"
    body = {"package_id": str(package.id)}
    before = api.post(url, json=body, headers=officer).json()

    package.price, package.lesson_quota, package.is_active = 2000, 1, False
    db.commit()

    assert api.get(url, headers=officer).json() == [before]
    assert (before["agreed_price"], before["lesson_quota"]) == ("1000.00", 5)
    other = f"{LEARNERS}/{add_learner(db).id}/enrollments"
    assert api.post(other, json=body, headers=officer).status_code == 404


def test_simultaneous_enrollment_in_one_package_happens_once(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    learner = add_learner(db)
    body = car_package(db)

    def enroll(_: int) -> int:
        return api.post(
            f"{LEARNERS}/{learner.id}/enrollments", json=body, headers=officer
        ).status_code

    with ThreadPoolExecutor(5) as pool:
        assert sorted(pool.map(enroll, range(5))) == [201] + [409] * 4
    rows = select(Enrollment).where(Enrollment.learner_id == learner.id)
    assert len(db.scalars(rows).all()) == 1


def test_cold_learner_must_be_reopened_before_enrolling(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    learner = add_learner(db)
    learner.status = LearnerStatus.COLD_CLOSED
    db.commit()
    url = f"{LEARNERS}/{learner.id}/enrollments"

    assert api.post(url, json=car_package(db), headers=officer).status_code == 409
    assert api.get(url, headers=officer).json() == []


def test_learner_login_is_created_once_and_needs_a_free_phone(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    learner, sibling = add_learner(db), add_learner(db)
    sibling.phone = learner.phone
    learner.email = None
    db.commit()

    def give_login(to: Learner, body: dict[str, str]) -> int:
        return api.post(
            f"{LEARNERS}/{to.id}/login", json=body, headers=officer
        ).status_code

    # Login codes need somewhere to go.
    assert give_login(learner, {}) == 409
    learner.email = "asha@example.com"
    db.commit()
    assert give_login(learner, {}) == 201
    assert give_login(learner, {"phone": new_phone()}) == 409
    assert give_login(sibling, {}) == 409
    assert give_login(sibling, {"phone": new_phone()}) == 201
    login = db.scalars(select(User).where(User.phone == learner.phone)).one()
    mine = api.get(LEARNERS, headers=auth(login)).json()
    assert [row["id"] for row in mine] == [str(learner.id)]

    assert login.email == "asha@example.com"
    for email, status in (("new@example.com", 200), (None, 409)):
        response = api.patch(
            f"{LEARNERS}/{learner.id}", json={"email": email}, headers=officer
        )
        assert response.status_code == status
        db.refresh(login)
        assert login.email == "new@example.com"


def test_document_upload_is_signed_then_reviewed_once(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    user = add_user(db, UserRole.LEARNER)
    learner = add_learner(db, user)
    url = f"{LEARNERS}/{learner.id}/documents"

    created = api.post(url, json=PHOTO, headers=auth(user))

    assert created.status_code == 201
    upload, document = created.json()["upload"], created.json()["document"]
    assert upload["headers"] == {"Content-Type": "image/png", "If-None-Match": "*"}
    signed = parse_qs(urlsplit(upload["url"]).query)
    # Size, type and no-overwrite are in the signature, so storage enforces them.
    assert signed["X-Amz-SignedHeaders"] == [
        "content-length;content-type;host;if-none-match"
    ]
    assert signed["X-Amz-Expires"] == ["300"]

    document_url = f"{url}/{document['id']}"
    download = api.get(f"{document_url}/url", headers=auth(user)).json()["url"]
    assert urlsplit(download).path == urlsplit(upload["url"]).path
    elsewhere = document_url.replace(str(learner.id), str(add_learner(db).id))
    assert api.get(f"{elsewhere}/url", headers=officer).status_code == 404

    def review(status: str) -> int:
        return api.post(
            f"{document_url}/review", json={"status": status}, headers=officer
        ).status_code

    assert review("VERIFIED") == 200
    assert review("REJECTED") == 409
    (listed,) = api.get(url, headers=officer).json()
    assert listed["status"] == "VERIFIED"
    assert listed["reviewed_by_user_id"] is not None
    assert messages(db, learner_id=learner.id) == []


def test_rejected_document_is_asked_for_again(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    learner = add_learner(db)
    url = f"{LEARNERS}/{learner.id}/documents"
    document = api.post(url, json=PHOTO, headers=officer).json()["document"]
    review = f"{url}/{document['id']}/review"

    api.post(review, json={"status": "REJECTED"}, headers=officer)

    assert messages(db, learner_id=learner.id) == ["document_rejected"]


@pytest.mark.parametrize(
    "bad",
    [
        {"content_type": "text/html"},
        {"size_bytes": 10 * 1024 * 1024 + 1},
        {"size_bytes": 0},
    ],
)
def test_unsafe_uploads_are_refused(
    api: TestClient, db: Session, officer: dict[str, str], bad: dict
) -> None:
    url = f"{LEARNERS}/{add_learner(db).id}/documents"

    assert api.post(url, json=PHOTO | bad, headers=officer).status_code == 422


def test_records_stay_hidden_from_people_they_do_not_belong_to(
    api: TestClient, db: Session
) -> None:
    learner = add_learner(db, add_user(db, UserRole.LEARNER))
    parent = add_user(db, UserRole.PARENT)
    db.add(
        ParentLearnerLink(
            parent_user_id=parent.id,
            learner_id=learner.id,
            consent_granted_by_learner=True,
            consent_timestamp=datetime.now(UTC),
        )
    )
    seed_sample_fleet(db)
    assigned, other_instructor = db.scalars(select(Instructor).limit(2)).all()
    start = datetime(2031, 1, 6, 7, tzinfo=UTC)
    reservation = Reservation(
        reservation_type=ReservationType.LESSON,
        vehicle_id=db.scalar(select(Vehicle.id).limit(1)),
        instructor_id=assigned.id,
        start_at=start,
        end_at=start + timedelta(minutes=45),
    )
    db.add(reservation)
    db.flush()
    db.add(
        Lesson(
            reservation_id=reservation.id,
            learner_id=learner.id,
            lesson_type=LessonType.TRIAL,
        )
    )
    db.commit()

    def status(user_id: UUID, path: str = "") -> int:
        headers = auth(db.get_one(User, user_id))
        return api.get(f"{LEARNERS}/{learner.id}{path}", headers=headers).status_code

    stranger = add_user(db, UserRole.LEARNER).id
    assert status(learner.user_id, "/documents") == 200
    assert status(parent.id, "/enrollments") == 200
    assert status(parent.id, "/documents") == 403
    assert status(assigned.user_id) == 200
    assert status(assigned.user_id, "/documents") == 403
    assert status(assigned.user_id, "/enrollments") == 403
    assert status(other_instructor.user_id) == 403
    assert status(stranger) == status(stranger, "/documents") == 403

    reservation.is_active = False
    db.commit()
    assert status(assigned.user_id) == 403


def test_staff_enroll_a_licence_holder_in_the_refresher(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    learner = add_learner(db)
    refresher = db.scalar(select(Package.id).where(Package.code == "REFRESHER"))
    url = "/api/v1/enrollments"
    body = {"package_id": str(refresher)}
    assert api.post(url, json=body, headers=officer).status_code == 422

    created = api.post(url, json=body | {"learner_id": str(learner.id)}, headers=officer)

    assert created.status_code == 201
    assert messages(db, learner_id=learner.id) == ["enrolled"]


def test_enrollment_and_quota_are_open_to_the_family_only(
    api: TestClient, db: Session, officer: dict[str, str]
) -> None:
    learner = add_learner(db, add_user(db, UserRole.LEARNER))
    parent, stranger = add_user(db, UserRole.PARENT), add_user(db, UserRole.PARENT)
    db.add(
        ParentLearnerLink(
            parent_user_id=parent.id,
            learner_id=learner.id,
            consent_granted_by_learner=True,
            consent_timestamp=datetime.now(UTC),
        )
    )
    db.commit()
    created = api.post(
        f"{LEARNERS}/{learner.id}/enrollments", json=car_package(db), headers=officer
    )
    url = f"/api/v1/enrollments/{created.json()['id']}"

    for path in (url, f"{url}/quota"):
        assert api.get(path, headers=auth(parent)).status_code == 200
        assert api.get(path, headers=auth(stranger)).status_code == 404


def test_document_sent_through_the_api_is_asked_for_again_when_rejected(
    api: TestClient, db: Session, officer: dict[str, str], tmp_path: Path
) -> None:
    storage = LocalDocumentStorage(tmp_path, "test-secret")
    app.dependency_overrides[document_storage] = lambda: storage
    # Still an enquiry: documents are collected once, from the first contact.
    learner = add_learner(db)
    try:
        sent = api.post(
            "/api/v1/documents/upload",
            data={"learner_id": str(learner.id), "document_type": "PHOTO"},
            files={"file": ("me.png", b"\x89PNG\r\n\x1a\n", "image/png")},
            headers=officer,
        )
        assert sent.status_code == 201
        rejected = api.post(
            f"/api/v1/documents/{sent.json()['id']}/reject",
            json={"reason": "Too dark"},
            headers=officer,
        )
    finally:
        app.dependency_overrides.clear()

    assert rejected.json()["status"] == "REJECTED"
    assert messages(db, learner_id=learner.id) == ["document_rejected"]
