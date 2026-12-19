from decimal import Decimal
from types import SimpleNamespace
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

import pytest
from sqlalchemy.exc import SQLAlchemyError

from app.core.exceptions import AppException
from app.integrations.storage.base import StorageError
from app.integrations.storage.factory import get_document_storage
from app.integrations.storage.local import LocalDocumentStorage
from app.models import Enrollment, Package
from app.models.identity import UserRole
from app.models.onboarding import (
    DocumentType,
    LearnerStatus,
    VerificationStatus,
)
from app.schemas.package import PackagePatch
from app.services import (
    document_service,
    enrollment_service,
    package_service,
)
from app.services.quota_service import calculate_quota


def test_package_configuration_update_audits_decimal_values() -> None:
    package = SimpleNamespace(
        id=uuid4(),
        price=Decimal("7500.00"),
        name="Car Learner",
    )
    db = SimpleNamespace(
        get=lambda *_args, **_kwargs: package,
        add=lambda event: setattr(db, "audit", event),
        flush=lambda: None,
    )
    actor = SimpleNamespace(id=uuid4())

    updated = package_service.update_package(
        db, package.id, actor, PackagePatch(price=Decimal("8000.00"))
    )

    assert updated.price == Decimal("8000.00")
    assert db.audit.details == {
        "previous": {"price": "7500.00"},
        "new": {"price": "8000.00"},
    }


def test_package_configuration_rejects_null_required_price() -> None:
    package = SimpleNamespace(id=uuid4())
    db = SimpleNamespace(get=lambda *_args, **_kwargs: package)

    with pytest.raises(AppException) as error:
        package_service.update_package(
            db, package.id, SimpleNamespace(id=uuid4()), PackagePatch(price=None)
        )

    assert error.value.code == "INVALID_PACKAGE_CONFIGURATION"


def test_enrollment_snapshots_current_package_entitlements() -> None:
    learner = SimpleNamespace(
        id=uuid4(), user_id=None, status=LearnerStatus.TRIAL
    )
    package = SimpleNamespace(
        id=uuid4(),
        code="CAR_LEARNER",
        is_active=True,
        lesson_quota=20,
        lesson_duration_min=45,
        simulator_quota=4,
        price=Decimal("7500.00"),
        extra_lesson_rate=Decimal("450.00"),
        allow_late_cancel_deduction=True,
        includes_road_signs=True,
        includes_theory_classes=True,
        includes_home_pickup=True,
        includes_licence_help=False,
    )
    added: list[object] = []
    db = SimpleNamespace(
        get=lambda model, *_args, **_kwargs: (
            learner if model.__name__ == "Learner" else package
        ),
        scalar=lambda *_args, **_kwargs: None,
        scalars=lambda *_args, **_kwargs: [],
        add=added.append,
        flush=lambda: [
            setattr(row, "id", uuid4())
            for row in added
            if isinstance(row, Enrollment) and row.id is None
        ],
    )
    actor = SimpleNamespace(id=uuid4(), role=UserRole.OFFICER)

    enrollment = enrollment_service.create_enrollment(
        db, actor, learner_id=learner.id, package_id=package.id
    )

    assert enrollment.agreed_price == Decimal("7500.00")
    assert enrollment.lesson_quota == 20
    assert enrollment.simulator_quota == 4
    assert enrollment.allow_late_cancel_deduction is True
    assert learner.status is LearnerStatus.ENROLLED
    assert any(getattr(row, "event_type", None) == "enrollment.created" for row in added)


def test_duplicate_active_enrollment_is_rejected() -> None:
    learner = SimpleNamespace(id=uuid4(), user_id=None, status=LearnerStatus.ENROLLED)
    package = SimpleNamespace(id=uuid4(), code="CAR_LEARNER", is_active=True)
    db = SimpleNamespace(
        get=lambda model, *_args, **_kwargs: (
            learner if model.__name__ == "Learner" else package
        ),
        scalar=lambda *_args, **_kwargs: uuid4(),
    )

    with pytest.raises(AppException) as error:
        enrollment_service.create_enrollment(
            db,
            SimpleNamespace(id=uuid4(), role=UserRole.OFFICER),
            learner_id=learner.id,
            package_id=package.id,
        )

    assert error.value.code == "DUPLICATE_ACTIVE_ENROLLMENT"


def test_refresher_enrollment_is_blocked_without_licence_schema() -> None:
    learner = SimpleNamespace(id=uuid4(), user_id=None, status=LearnerStatus.ENROLLED)
    package = SimpleNamespace(id=uuid4(), code="REFRESHER", is_active=True)
    db = SimpleNamespace(
        get=lambda model, *_args, **_kwargs: (
            learner if model.__name__ == "Learner" else package
        )
    )

    with pytest.raises(AppException) as error:
        enrollment_service.create_enrollment(
            db,
            SimpleNamespace(id=uuid4(), role=UserRole.OFFICER),
            learner_id=learner.id,
            package_id=package.id,
        )

    assert error.value.code == "REFRESHER_ELIGIBILITY_UNAVAILABLE"


def test_quota_calculation_separates_cancellations_and_extra_lessons() -> None:
    quota = calculate_quota(
        total_lessons=20,
        completed_lessons=8,
        cancelled_lessons=2,
        quota_deductions=1,
        extra_lessons=2,
        extra_lesson_rate=Decimal("450.00"),
        simulator_required=4,
        simulator_completed=5,
    )

    assert quota.remaining_lessons == 11
    assert quota.cancelled_lessons == 2
    assert quota.extra_lesson_charges == Decimal("900.00")
    assert quota.simulator_remaining == 0


def test_local_storage_uses_short_lived_signed_downloads(tmp_path) -> None:
    storage = LocalDocumentStorage(tmp_path, "test-secret")
    key = f"learners/{uuid4()}/{uuid4().hex}"
    storage.put(key, b"%PDF-1.7 test", "application/pdf", "proof.pdf")
    url = storage.presign_download(
        key, uuid4(), "proof.pdf", "application/pdf", 300, "https://local/content"
    )
    token = parse_qs(urlparse(url).query)

    content, metadata = storage.read_signed(
        key, int(token["expires"][0]), token["signature"][0]
    )

    assert content == b"%PDF-1.7 test"
    assert metadata.filename == "proof.pdf"
    with pytest.raises(StorageError):
        storage.read_signed(key, int(token["expires"][0]), "0" * 64)


def test_local_storage_rejects_path_traversal(tmp_path) -> None:
    storage = LocalDocumentStorage(tmp_path, "test-secret")

    with pytest.raises(StorageError):
        storage.put("../outside", b"private", "application/pdf", "proof.pdf")


def test_document_upload_validates_mime_and_file_signature() -> None:
    assert document_service.validate_file(b"%PDF-1.7", "application/pdf")
    with pytest.raises(AppException) as error:
        document_service.validate_file(b"\x89PNG\r\n\x1a\n", "application/pdf")
    assert error.value.code == "INVALID_FILE_FORMAT"


def test_document_upload_rejects_files_over_the_limit() -> None:
    with pytest.raises(AppException) as error:
        document_service.validate_file(
            b"%PDF-" + b"0" * document_service.MAX_DOCUMENT_SIZE,
            "application/pdf",
        )
    assert error.value.code == "FILE_TOO_LARGE"


def test_document_filename_drops_client_path_components() -> None:
    assert document_service.sanitize_filename(r"..\private\id.pdf") == "id.pdf"


def test_rejected_document_can_be_reverified_and_audited() -> None:
    document = SimpleNamespace(
        id=uuid4(),
        status=VerificationStatus.REJECTED,
        reviewed_by_user_id=None,
        reviewed_at=None,
    )
    added: list[object] = []
    db = SimpleNamespace(
        get=lambda *_args, **_kwargs: document,
        add=added.append,
        flush=lambda: None,
    )
    actor = SimpleNamespace(id=uuid4())

    verified = document_service.verify_document(db, actor, document.id)

    assert verified.status is VerificationStatus.VERIFIED
    assert verified.reviewed_by_user_id == actor.id
    assert added[0].action == "document.reverified"


def test_local_storage_cannot_be_used_outside_development(monkeypatch) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "document_storage_backend", "local")
    monkeypatch.setattr(settings, "environment", "production")
    get_document_storage.cache_clear()

    with pytest.raises(StorageError, match="only allowed in development"):
        get_document_storage()

    get_document_storage.cache_clear()


def test_document_upload_cleans_object_if_database_flush_fails(tmp_path) -> None:
    storage = LocalDocumentStorage(tmp_path, "test-secret")
    learner = SimpleNamespace(id=uuid4(), user_id=None, status=LearnerStatus.ENROLLED)
    db = SimpleNamespace(
        get=lambda *_args, **_kwargs: learner,
        add=lambda _row: None,
        flush=lambda: (_ for _ in ()).throw(SQLAlchemyError("database unavailable")),
        rollback=lambda: None,
    )

    with pytest.raises(AppException) as error:
        document_service.upload_document(
            db,
            storage,
            SimpleNamespace(id=uuid4(), role=UserRole.OFFICER),
            learner.id,
            DocumentType.ID_PROOF,
            "id.pdf",
            "application/pdf",
            b"%PDF-1.7 content",
        )

    assert error.value.code == "DOCUMENT_PERSISTENCE_UNAVAILABLE"
    assert not any(path.is_file() for path in tmp_path.rglob("*"))
