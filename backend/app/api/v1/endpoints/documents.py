from datetime import UTC, datetime
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends
from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import STAFF, get_current_user, learner_access
from app.models import Learner, LearnerDocument, User
from app.models.identity import UserRole
from app.models.onboarding import VerificationStatus
from app.schemas.documents import (
    DocumentCreate,
    DocumentCreated,
    DocumentOut,
    DocumentReview,
    SignedUrl,
)
from app.services.events import record, tell
from app.services.storage import sign_download, sign_upload

router = APIRouter(prefix="/learners/{learner_id}/documents", tags=["documents"])

# ID proofs: parents and instructors get no access, even to a learner they can see.
DOCUMENT_ROLES = (*STAFF, UserRole.LEARNER)


def _document(learner: Learner, document_id: UUID) -> Select[tuple[LearnerDocument]]:
    return select(LearnerDocument).where(
        LearnerDocument.id == document_id, LearnerDocument.learner_id == learner.id
    )


@router.post("", status_code=201, summary="Register a document and get its upload URL")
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


@router.get("", summary="List a learner's documents")
def list_documents(
    learner: Learner = Depends(learner_access(*DOCUMENT_ROLES)),
    db: Session = Depends(get_db),
) -> list[DocumentOut]:
    return db.scalars(
        select(LearnerDocument)
        .where(LearnerDocument.learner_id == learner.id)
        .order_by(LearnerDocument.created_at)
    ).all()


@router.get("/{document_id}/url", summary="Get a short-lived download URL")
def get_document_url(
    document_id: UUID,
    learner: Learner = Depends(learner_access(*DOCUMENT_ROLES)),
    db: Session = Depends(get_db),
) -> SignedUrl:
    document = db.scalar(_document(learner, document_id))
    if document is None:
        raise AppException(404, "Document not found.")
    return sign_download(document.object_key)


@router.post("/{document_id}/review", summary="Verify or reject a document")
def review_document(
    document_id: UUID,
    body: DocumentReview,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentOut:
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
