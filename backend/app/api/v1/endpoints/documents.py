import logging
from datetime import UTC, datetime
from typing import Annotated
from urllib.parse import quote
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile
from fastapi.responses import Response
from sqlalchemy import Select, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import (
    STAFF,
    get_current_user,
    learner_access,
    require_roles,
)
from app.integrations.storage import (
    DocumentStorage,
    StorageError,
    get_document_storage,
)
from app.models import Learner, LearnerDocument, User
from app.models.identity import UserRole
from app.models.onboarding import DocumentType, VerificationStatus
from app.schemas.document import (
    DocumentOut,
    DocumentReject,
    DownloadLink,
    SignatureConsent,
    SignatureConsentOut,
)
from app.schemas.documents import (
    DocumentCreate,
    DocumentCreated,
    DocumentReview,
    SignedUrl,
)
from app.schemas.documents import DocumentOut as LearnerDocumentOut
from app.services import document_service
from app.services.events import record, tell
from app.services.storage import sign_download, sign_upload

router = APIRouter(tags=["documents"])
_DOCUMENT_READERS = (UserRole.OWNER, UserRole.OFFICER, UserRole.LEARNER)
_DOCUMENT_UPLOADERS = (UserRole.OWNER, UserRole.OFFICER, UserRole.LEARNER)
_logger = logging.getLogger(__name__)


def document_storage() -> DocumentStorage:
    try:
        return get_document_storage()
    except StorageError as exc:
        raise AppException(
            503, "Private document storage is not configured.", code="STORAGE_UNAVAILABLE"
        ) from exc


@router.post(
    "/documents/upload",
    status_code=201,
    response_model=DocumentOut,
    summary="Upload a learner's private document",
)
async def upload_document(
    learner_id: Annotated[UUID, Form()],
    document_type: Annotated[str, Form()],
    file: Annotated[UploadFile, File()],
    user: User = Depends(require_roles(*_DOCUMENT_UPLOADERS)),
    db: Session = Depends(get_db),
    storage: DocumentStorage = Depends(document_storage),
) -> DocumentOut:
    filename = file.filename or ""
    try:
        content = await file.read(document_service.MAX_DOCUMENT_SIZE + 1)
    finally:
        await file.close()

    try:
        parsed_document_type = DocumentType(document_type)
    except ValueError as exc:
        raise AppException(
            422,
            "The document type is not supported by the current database schema.",
            code="INVALID_DOCUMENT_TYPE",
        ) from exc

    document, metadata = document_service.upload_document(
        db,
        storage,
        user,
        learner_id,
        parsed_document_type,
        filename,
        file.content_type,
        content,
    )
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        try:
            storage.delete(document.object_key)
        except StorageError:
            _logger.exception(
                "Could not remove orphaned document object %s", document.object_key
            )
        raise AppException(
            503,
            "Document metadata could not be saved.",
            code="DOCUMENT_PERSISTENCE_UNAVAILABLE",
        ) from exc
    return document_service.document_out(document, metadata)


LEARNER_DOCUMENTS = "/learners/{learner_id}/documents"
# ID proofs: parents and instructors get no access, even to a learner they can see.
DOCUMENT_ROLES = (*STAFF, UserRole.LEARNER)


def _document(learner: Learner, document_id: UUID) -> Select[tuple[LearnerDocument]]:
    return select(LearnerDocument).where(
        LearnerDocument.id == document_id, LearnerDocument.learner_id == learner.id
    )


@router.post(
    LEARNER_DOCUMENTS, status_code=201, summary="Register a document and get its upload URL"
)
def create_document(
    body: DocumentCreate,
    learner: Learner = Depends(learner_access(*DOCUMENT_ROLES)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentCreated:
    document = LearnerDocument(
        learner_id=learner.id,
        document_type=body.document_type,
        # No user input in the key, not even the file name.
        object_key=f"learners/{learner.id}/{uuid4()}",
    )
    db.add(document)
    db.flush()
    record(
        db,
        user,
        "document.created",
        document,
        {"document_type": body.document_type},
    )
    upload = sign_upload(document.object_key, body.content_type, body.size_bytes)
    db.commit()
    return DocumentCreated(document=document, upload=upload)


@router.get(LEARNER_DOCUMENTS, summary="List a learner's documents")
def list_documents(
    learner: Learner = Depends(learner_access(*DOCUMENT_ROLES)),
    db: Session = Depends(get_db),
) -> list[LearnerDocumentOut]:
    return db.scalars(
        select(LearnerDocument)
        .where(LearnerDocument.learner_id == learner.id)
        .order_by(LearnerDocument.created_at)
    ).all()


@router.get(
    LEARNER_DOCUMENTS + "/{document_id}/url", summary="Get a short-lived download URL"
)
def get_document_url(
    document_id: UUID,
    learner: Learner = Depends(learner_access(*DOCUMENT_ROLES)),
    db: Session = Depends(get_db),
) -> SignedUrl:
    document = db.scalar(_document(learner, document_id))
    if document is None:
        raise AppException(404, "Document not found.")
    return sign_download(document.object_key)


@router.post(
    LEARNER_DOCUMENTS + "/{document_id}/review", summary="Verify or reject a document"
)
def review_document(
    document_id: UUID,
    body: DocumentReview,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LearnerDocumentOut:
    # shortcut: does not check the file was uploaded, add a storage HEAD call if staff verify blind
    document = db.scalar(_document(learner, document_id).with_for_update())
    if document is None:
        raise AppException(404, "Document not found.")
    if document.status != VerificationStatus.PENDING:
        raise AppException(409, "This document has already been reviewed.")
    document.status = body.status
    document.reviewed_by_user_id = user.id
    document.reviewed_at = datetime.now(UTC)
    audit_id = record(
        db, user, "document.reviewed", document, {"status": body.status}
    )
    if body.status == VerificationStatus.REJECTED:
        name = document.document_type.replace("_", " ").lower()
        tell(db, audit_id, learner, "document_rejected", document=name)
    db.commit()
    return document


@router.post(
    "/documents/{document_id}/verify",
    response_model=DocumentOut,
    summary="Verify or re-verify a learner document",
)
def verify_document(
    document_id: UUID,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
    storage: DocumentStorage = Depends(document_storage),
) -> DocumentOut:
    document = document_service.verify_document(db, user, document_id)
    metadata = document_service.get_metadata(storage, document.object_key)
    db.commit()
    return document_service.document_out(document, metadata)


@router.post(
    "/documents/{document_id}/reject",
    response_model=DocumentOut,
    summary="Reject a pending document and audit the reason",
)
def reject_document(
    document_id: UUID,
    body: DocumentReject,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
    storage: DocumentStorage = Depends(document_storage),
) -> DocumentOut:
    document = document_service.reject_document(db, user, document_id, body.reason)
    name = document.document_type.replace("_", " ").lower()
    learner = db.get_one(Learner, document.learner_id)
    # A document is rejected at most once, so its ID makes the message unique.
    tell(db, document.id, learner, "document_rejected", document=name)
    metadata = document_service.get_metadata(storage, document.object_key)
    db.commit()
    return document_service.document_out(document, metadata)


@router.get(
    "/documents/{document_id}/download",
    response_model=DownloadLink,
    summary="Create a short-lived authorized document download link",
)
def download_document(
    document_id: UUID,
    request: Request,
    user: User = Depends(require_roles(*_DOCUMENT_READERS)),
    db: Session = Depends(get_db),
    storage: DocumentStorage = Depends(document_storage),
) -> DownloadLink:
    content_url = str(
        request.url_for("download_document_content", document_id=str(document_id))
    )
    url, expires_at = document_service.create_download_link(
        db, storage, user, document_id, content_url
    )
    return DownloadLink(download_url=url, expires_at=expires_at)


@router.get(
    "/documents/{document_id}/content",
    name="download_document_content",
    include_in_schema=False,
)
def download_document_content(
    document_id: UUID,
    expires: Annotated[int, Query(gt=0)],
    signature: Annotated[str, Query(min_length=64, max_length=64)],
    db: Session = Depends(get_db),
    storage: DocumentStorage = Depends(document_storage),
) -> Response:
    if not storage.is_local:
        raise AppException(404, "Document not found.", code="DOCUMENT_NOT_FOUND")
    content, metadata = document_service.read_local_signed_document(
        db, storage, document_id, expires, signature
    )
    filename = metadata.filename.replace('"', "")
    return Response(
        content=content,
        media_type=metadata.content_type,
        headers={
            "Content-Disposition": (
                f"attachment; filename*=UTF-8''{quote(filename, safe='')}"
            ),
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post(
    "/learners/{learner_id}/signature",
    status_code=201,
    summary="Capture explicit enrollment e-signature consent",
)
def capture_signature_consent(
    learner_id: UUID,
    body: SignatureConsent,
    user: User = Depends(
        require_roles(UserRole.OWNER, UserRole.OFFICER, UserRole.LEARNER)
    ),
    db: Session = Depends(get_db),
) -> SignatureConsentOut:
    return document_service.capture_signature_consent(
        db, user, learner_id, body.purpose, body.document_id
    )
