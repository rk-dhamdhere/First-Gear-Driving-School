import logging
import re
import unicodedata
from datetime import UTC, datetime, timedelta
from pathlib import PurePath
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.integrations.storage.base import DocumentStorage, ObjectMetadata, StorageError
from app.models import AuditEvent, Learner, LearnerDocument, User
from app.models.identity import UserRole
from app.models.onboarding import (
    DocumentType,
    LearnerStatus,
    VerificationStatus,
)
from app.schemas.document import DocumentOut

logger = logging.getLogger(__name__)
MAX_DOCUMENT_SIZE = 10 * 1024 * 1024
DOWNLOAD_TTL_SECONDS = 300

_SIGNATURES = {
    "application/pdf": lambda data: data.startswith(b"%PDF-"),
    "image/jpeg": lambda data: data.startswith(b"\xff\xd8\xff"),
    "image/png": lambda data: data.startswith(b"\x89PNG\r\n\x1a\n"),
}
_EXTENSIONS = {
    "application/pdf": {".pdf"},
    "image/jpeg": {".jpg", ".jpeg"},
    "image/png": {".png"},
}
_CONTROL_CHARS = re.compile(r"[\x00-\x1f\x7f]")


def sanitize_filename(filename: str) -> str:
    filename = unicodedata.normalize("NFC", filename)
    basename = PurePath(filename.replace("\\", "/")).name
    clean = _CONTROL_CHARS.sub("", basename).strip().strip(".")
    if not clean:
        raise AppException(422, "A valid filename is required.", code="INVALID_FILE_FORMAT")
    return clean[:255]


def validate_file(content: bytes, content_type: str | None) -> str:
    if len(content) > MAX_DOCUMENT_SIZE:
        raise AppException(413, "Document exceeds the 10 MiB size limit.", code="FILE_TOO_LARGE")
    if not content:
        raise AppException(422, "The uploaded document is empty.", code="INVALID_FILE_FORMAT")
    checked_type = content_type or ""
    validator = _SIGNATURES.get(checked_type)
    if validator is None or not validator(content):
        raise AppException(
            422,
            "Only valid PDF, JPEG, or PNG documents are supported.",
            code="INVALID_FILE_FORMAT",
        )
    return checked_type


def upload_document(
    db: Session,
    storage: DocumentStorage,
    actor: User,
    learner_id: UUID,
    document_type: DocumentType,
    filename: str,
    content_type: str | None,
    content: bytes,
) -> tuple[LearnerDocument, ObjectMetadata]:
    learner = _accessible_learner(db, actor, learner_id, upload=True)
    if learner.status is not LearnerStatus.ENROLLED:
        raise AppException(
            409,
            "Documents can be uploaded after enrollment conversion.",
            code="DOCUMENT_UPLOAD_NOT_ALLOWED",
        )
    safe_filename = sanitize_filename(filename)
    checked_type = validate_file(content, content_type)
    if PurePath(safe_filename).suffix.lower() not in _EXTENSIONS[checked_type]:
        raise AppException(
            422,
            "The filename extension does not match the document content.",
            code="INVALID_FILE_FORMAT",
        )
    key = f"learners/{learner.id}/{uuid4().hex}"
    try:
        storage.put(key, content, checked_type, safe_filename)
    except StorageError as exc:
        raise AppException(
            503, "Private document storage is unavailable.", code="STORAGE_UNAVAILABLE"
        ) from exc

    try:
        document = LearnerDocument(
            learner_id=learner.id,
            document_type=document_type,
            object_key=key,
            status=VerificationStatus.PENDING,
        )
        db.add(document)
        db.flush()
        db.add(
            AuditEvent(
                actor_user_id=actor.id,
                action="document.uploaded",
                entity_type="learner_document",
                entity_id=document.id,
                details={
                    "new": {
                        "status": VerificationStatus.PENDING.value,
                        "document_type": document_type.value,
                    },
                    "mime_type": checked_type,
                    "file_size": len(content),
                },
            )
        )
        db.flush()
    except SQLAlchemyError as exc:
        db.rollback()
        _delete_uploaded_object(storage, key)
        raise AppException(
            503,
            "Document metadata could not be saved.",
            code="DOCUMENT_PERSISTENCE_UNAVAILABLE",
        ) from exc
    metadata = ObjectMetadata(safe_filename, checked_type, len(content))
    return document, metadata


def list_learner_documents(
    db: Session,
    storage: DocumentStorage,
    actor: User,
    learner_id: UUID,
) -> list[DocumentOut]:
    _accessible_learner(db, actor, learner_id)
    rows = db.scalars(
        select(LearnerDocument)
        .where(LearnerDocument.learner_id == learner_id)
        .order_by(LearnerDocument.created_at.desc(), LearnerDocument.id)
    )
    return [_document_out(row, storage) for row in rows]


def verify_document(
    db: Session, actor: User, document_id: UUID
) -> LearnerDocument:
    document = db.get(LearnerDocument, document_id, with_for_update=True)
    if document is None:
        raise AppException(404, "Document not found.", code="DOCUMENT_NOT_FOUND")
    if document.status is VerificationStatus.VERIFIED:
        raise AppException(
            409, "Document is already verified.", code="DOCUMENT_ALREADY_VERIFIED"
        )
    was_rejected = document.status is VerificationStatus.REJECTED
    document.status = VerificationStatus.VERIFIED
    document.reviewed_by_user_id = actor.id
    document.reviewed_at = datetime.now(UTC)
    db.add(
        AuditEvent(
            actor_user_id=actor.id,
            action="document.reverified" if was_rejected else "document.verified",
            entity_type="learner_document",
            entity_id=document.id,
            details={
                "previous": {
                    "status": (
                        VerificationStatus.REJECTED.value
                        if was_rejected
                        else VerificationStatus.PENDING.value
                    )
                },
                "new": {"status": VerificationStatus.VERIFIED.value},
            },
        )
    )
    db.flush()
    return document


def reject_document(
    db: Session, actor: User, document_id: UUID, reason: str
) -> LearnerDocument:
    document = db.get(LearnerDocument, document_id, with_for_update=True)
    if document is None:
        raise AppException(404, "Document not found.", code="DOCUMENT_NOT_FOUND")
    if document.status is not VerificationStatus.PENDING:
        raise AppException(
            409,
            "Only pending documents can be rejected.",
            code="DOCUMENT_ALREADY_REVIEWED",
        )
    normalized_reason = reason.strip()
    if not normalized_reason:
        raise AppException(
            422, "A rejection reason is required.", code="REJECTION_REASON_REQUIRED"
        )
    document.status = VerificationStatus.REJECTED
    document.reviewed_by_user_id = actor.id
    document.reviewed_at = datetime.now(UTC)
    db.add(
        AuditEvent(
            actor_user_id=actor.id,
            action="document.rejected",
            entity_type="learner_document",
            entity_id=document.id,
            details={
                "previous": {"status": VerificationStatus.PENDING.value},
                "new": {"status": VerificationStatus.REJECTED.value},
                "reason": normalized_reason,
            },
        )
    )
    db.flush()
    return document


def create_download_link(
    db: Session,
    storage: DocumentStorage,
    actor: User,
    document_id: UUID,
    content_url: str,
) -> tuple[str, datetime]:
    document = db.get(LearnerDocument, document_id)
    if document is None:
        raise AppException(404, "Document not found.", code="DOCUMENT_NOT_FOUND")
    _accessible_learner(db, actor, document.learner_id)
    try:
        metadata = storage.head(document.object_key)
        expires_at = datetime.now(UTC) + timedelta(seconds=DOWNLOAD_TTL_SECONDS)
        url = storage.presign_download(
            document.object_key,
            document.id,
            metadata.filename,
            metadata.content_type,
            DOWNLOAD_TTL_SECONDS,
            content_url,
        )
    except StorageError as exc:
        raise AppException(
            503, "Secure document download is unavailable.", code="STORAGE_UNAVAILABLE"
        ) from exc
    return url, expires_at


def read_local_signed_document(
    db: Session,
    storage: DocumentStorage,
    document_id: UUID,
    expires_at: int,
    signature: str,
) -> tuple[bytes, ObjectMetadata]:
    document = db.get(LearnerDocument, document_id)
    if document is None:
        raise AppException(404, "Document not found.", code="DOCUMENT_NOT_FOUND")
    try:
        return storage.read_signed(document.object_key, expires_at, signature)
    except StorageError as exc:
        raise AppException(
            404, "The download link is invalid or expired.", code="DOCUMENT_NOT_FOUND"
        ) from exc


def assert_signature_consent_target(
    db: Session, actor: User, learner_id: UUID
) -> None:
    learner = _accessible_learner(db, actor, learner_id, upload=True)
    if learner.status is not LearnerStatus.ENROLLED:
        raise AppException(
            409,
            "Consent can only be captured after enrollment conversion.",
            code="DOCUMENT_UPLOAD_NOT_ALLOWED",
        )
    raise AppException(
        503,
        "E-signature consent cannot be recorded until consent fields and a consent model are added to the database.",
        code="CONSENT_SCHEMA_UNAVAILABLE",
    )


def _document_out(
    row: LearnerDocument, storage: DocumentStorage
) -> DocumentOut:
    try:
        metadata = storage.head(row.object_key)
    except StorageError as exc:
        raise AppException(
            503,
            "Document metadata is unavailable from private storage.",
            code="STORAGE_UNAVAILABLE",
        ) from exc
    return document_out(row, metadata)


def document_out(
    row: LearnerDocument, metadata: ObjectMetadata
) -> DocumentOut:
    return DocumentOut(
        id=row.id,
        learner_id=row.learner_id,
        document_type=row.document_type,
        status=row.status,
        reviewed_by_user_id=row.reviewed_by_user_id,
        reviewed_at=row.reviewed_at,
        created_at=row.created_at,
        original_filename=metadata.filename,
        mime_type=metadata.content_type,
        file_size=metadata.size,
    )


def get_metadata(storage: DocumentStorage, key: str) -> ObjectMetadata:
    try:
        return storage.head(key)
    except StorageError as exc:
        raise AppException(
            503,
            "Document metadata is unavailable from private storage.",
            code="STORAGE_UNAVAILABLE",
        ) from exc


def _accessible_learner(
    db: Session, actor: User, learner_id: UUID, *, upload: bool = False
) -> Learner:
    learner = db.get(Learner, learner_id)
    if learner is None:
        raise AppException(404, "Learner not found.", code="LEARNER_NOT_FOUND")
    if actor.role in (UserRole.OWNER, UserRole.OFFICER):
        return learner
    if actor.role is UserRole.LEARNER and learner.user_id == actor.id:
        return learner
    message = (
        "You can only upload documents for your own learner profile."
        if upload
        else "Document access is not allowed."
    )
    raise AppException(
        404 if actor.role is UserRole.LEARNER else 403,
        message,
        code="DOCUMENT_ACCESS_DENIED",
    )


def _delete_uploaded_object(storage: DocumentStorage, key: str) -> None:
    try:
        storage.delete(key)
    except StorageError:
        logger.exception("Could not remove orphaned document object %s", key)
