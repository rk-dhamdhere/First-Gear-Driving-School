from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.onboarding import DocumentType, VerificationStatus
from app.schemas.common import OrmModel

MAX_DOCUMENT_BYTES = 10 * 1024 * 1024


class DocumentCreate(BaseModel):
    document_type: DocumentType
    content_type: Literal["image/jpeg", "image/png", "application/pdf"]
    size_bytes: int = Field(gt=0, le=MAX_DOCUMENT_BYTES)


class DocumentReview(BaseModel):
    status: Literal[VerificationStatus.VERIFIED, VerificationStatus.REJECTED]


class DocumentOut(OrmModel):
    id: UUID
    learner_id: UUID
    document_type: DocumentType
    status: VerificationStatus
    reviewed_by_user_id: UUID | None
    reviewed_at: datetime | None
    created_at: datetime


class SignedUrl(BaseModel):
    url: str
    expires_in: int


class SignedUpload(SignedUrl):
    """PUT the file to `url` with exactly these headers."""

    headers: dict[str, str]


class DocumentCreated(BaseModel):
    document: DocumentOut
    upload: SignedUpload
