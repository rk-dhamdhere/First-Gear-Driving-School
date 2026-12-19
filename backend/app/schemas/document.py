from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.onboarding import DocumentType, VerificationStatus


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    learner_id: UUID
    document_type: DocumentType
    status: VerificationStatus
    reviewed_by_user_id: UUID | None
    reviewed_at: datetime | None
    created_at: datetime
    original_filename: str
    mime_type: str
    file_size: int


class DocumentReject(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


class DownloadLink(BaseModel):
    download_url: str
    expires_at: datetime


class SignatureConsent(BaseModel):
    consent: Literal[True]
    purpose: str = Field(min_length=1, max_length=200)
    document_id: UUID | None = None


class SignatureConsentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    learner_id: UUID
    document_id: UUID | None
    purpose: str
    consented_at: datetime
