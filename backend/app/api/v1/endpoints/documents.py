import logging
from typing import Annotated
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile
from fastapi.responses import Response
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import require_role
from app.integrations.storage import (
    DocumentStorage,
    StorageError,
    get_document_storage,
)
from app.models import User
from app.models.identity import UserRole
from app.models.onboarding import DocumentType
from app.schemas.document import (
    DocumentOut,
    DocumentReject,
    DownloadLink,
    SignatureConsent,
)
from app.services import document_service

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
    summary="Upload an enrolled learner's private document",
)
async def upload_document(
    learner_id: Annotated[UUID, Form()],
    document_type: Annotated[str, Form()],
    file: Annotated[UploadFile, File()],
    user: User = Depends(require_role(*_DOCUMENT_UPLOADERS)),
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


@router.get(
    "/learners/{learner_id}/documents",
    response_model=list[DocumentOut],
    summary="List documents visible to the authenticated learner or staff member",
)
def list_documents(
    learner_id: UUID,
    user: User = Depends(require_role(*_DOCUMENT_READERS)),
    db: Session = Depends(get_db),
    storage: DocumentStorage = Depends(document_storage),
) -> list[DocumentOut]:
    return document_service.list_learner_documents(db, storage, user, learner_id)


@router.post(
    "/documents/{document_id}/verify",
    response_model=DocumentOut,
    summary="Verify or re-verify a learner document",
)
def verify_document(
    document_id: UUID,
    user: User = Depends(require_role(UserRole.OWNER, UserRole.OFFICER)),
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
    user: User = Depends(require_role(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
    storage: DocumentStorage = Depends(document_storage),
) -> DocumentOut:
    document = document_service.reject_document(db, user, document_id, body.reason)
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
    user: User = Depends(require_role(*_DOCUMENT_READERS)),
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
                f"attachment; filename*=UTF-8''"
                f"{quote(filename, safe='')}"
            ),
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post(
    "/learners/{learner_id}/signature",
    summary="Capture explicit enrollment e-signature consent",
)
def capture_signature_consent(
    learner_id: UUID,
    body: SignatureConsent,
    user: User = Depends(
        require_role(UserRole.OWNER, UserRole.OFFICER, UserRole.LEARNER)
    ),
    db: Session = Depends(get_db),
) -> None:
    document_service.assert_signature_consent_target(db, user, learner_id)
