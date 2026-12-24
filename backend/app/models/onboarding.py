from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Enum,
    ForeignKey,
    Numeric,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAt, UpdatedAt, UuidPk
from app.models.identity import PHONE_IS_E164


class VehicleType(StrEnum):
    CAR = "CAR"
    SCOOTER = "SCOOTER"


class LearnerStatus(StrEnum):
    ENQUIRY = "ENQUIRY"
    TRIAL = "TRIAL"
    ENROLLED = "ENROLLED"
    COLD_CLOSED = "COLD_CLOSED"


class DocumentType(StrEnum):
    ID_PROOF = "ID_PROOF"
    ADDRESS_PROOF = "ADDRESS_PROOF"
    PHOTO = "PHOTO"
    E_SIGNATURE = "E_SIGNATURE"


class VerificationStatus(StrEnum):
    PENDING = "PENDING"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"


class EnrollmentStatus(StrEnum):
    ACTIVE = "ACTIVE"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


vehicle_type_enum = Enum(VehicleType, name="vehicle_type")


class Package(Base):
    __tablename__ = "packages"
    __table_args__ = (
        CheckConstraint("price >= 0 AND extra_lesson_rate >= 0", name="money"),
        CheckConstraint(
            "lesson_quota > 0 AND lesson_duration_min > 0 AND simulator_quota >= 0",
            name="quotas",
        ),
    )

    id: Mapped[UuidPk]
    # Stable key for code and the seed script; name is free to change.
    code: Mapped[str] = mapped_column(String(50), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    # NULL: not tied to one vehicle type (Refresher).
    vehicle_type: Mapped[VehicleType | None] = mapped_column(vehicle_type_enum)
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    lesson_quota: Mapped[int]
    lesson_duration_min: Mapped[int]
    simulator_quota: Mapped[int] = mapped_column(server_default=text("0"))
    # NULL: no agreed rate for extra lessons.
    extra_lesson_rate: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    allow_late_cancel_deduction: Mapped[bool] = mapped_column(
        server_default=text("false")
    )
    includes_road_signs: Mapped[bool] = mapped_column(server_default=text("false"))
    includes_theory_classes: Mapped[bool] = mapped_column(server_default=text("false"))
    includes_home_pickup: Mapped[bool] = mapped_column(server_default=text("false"))
    includes_licence_help: Mapped[bool] = mapped_column(server_default=text("false"))
    # False: the government licence fee is charged on top of the price.
    includes_govt_fee: Mapped[bool] = mapped_column(server_default=text("false"))
    is_active: Mapped[bool] = mapped_column(server_default=text("true"))
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class Learner(Base):
    __tablename__ = "learners"
    __table_args__ = (CheckConstraint(PHONE_IS_E164, name="phone_e164"),)

    id: Mapped[UuidPk]
    # NULL until the learner gets a login; an enquiry needs no account.
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"), unique=True)
    full_name: Mapped[str] = mapped_column(String(200))
    # Contact number, not a login: family members may share one.
    phone: Mapped[str] = mapped_column(String(16), index=True)
    email: Mapped[str | None] = mapped_column(String(320))
    status: Mapped[LearnerStatus] = mapped_column(
        Enum(LearnerStatus, name="learner_status"), server_default="ENQUIRY", index=True
    )
    vehicle_pref: Mapped[VehicleType | None] = mapped_column(vehicle_type_enum)
    wants_woman_instructor: Mapped[bool] = mapped_column(server_default=text("false"))
    pickup_location: Mapped[str | None] = mapped_column(String(500))
    # As told at the enquiry; NULL when not asked. The checked dates are on the RTO case.
    has_learner_licence: Mapped[bool | None]
    # Stops enquiry follow-ups only; lesson and licence messages still go out.
    follow_up_opted_out_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class LearnerDocument(Base):
    __tablename__ = "learner_documents"
    __table_args__ = (
        CheckConstraint(
            "(status = 'PENDING') = (reviewed_at IS NULL)"
            " AND (reviewed_at IS NULL) = (reviewed_by_user_id IS NULL)",
            name="review_recorded",
        ),
    )

    id: Mapped[UuidPk]
    learner_id: Mapped[UUID] = mapped_column(ForeignKey("learners.id"), index=True)
    document_type: Mapped[DocumentType] = mapped_column(
        Enum(DocumentType, name="document_type")
    )
    # Object storage key, never file content or a signed URL. 1024 is the S3 key limit.
    object_key: Mapped[str] = mapped_column(String(1024), unique=True)
    status: Mapped[VerificationStatus] = mapped_column(
        Enum(VerificationStatus, name="verification_status"), server_default="PENDING"
    )
    reviewed_by_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    reviewed_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]


class SignatureConsent(Base):
    """The learner agreed to `purpose`. Kept as history, never changed."""

    __tablename__ = "signature_consents"

    id: Mapped[UuidPk]
    learner_id: Mapped[UUID] = mapped_column(ForeignKey("learners.id"), index=True)
    # The drawn signature, if one was uploaded.
    document_id: Mapped[UUID | None] = mapped_column(ForeignKey("learner_documents.id"))
    purpose: Mapped[str] = mapped_column(String(200))
    # The learner, or the staff member whose device was used.
    captured_by_user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    consented_at: Mapped[CreatedAt]


class Enrollment(Base):
    __tablename__ = "enrollments"
    __table_args__ = (
        CheckConstraint("agreed_price >= 0 AND extra_lesson_rate >= 0", name="money"),
        # Target of the two-column foreign key on lessons.
        UniqueConstraint("id", "learner_id"),
        CheckConstraint(
            "lesson_quota > 0 AND lesson_duration_min > 0 AND simulator_quota >= 0",
            name="quotas",
        ),
    )

    id: Mapped[UuidPk]
    learner_id: Mapped[UUID] = mapped_column(ForeignKey("learners.id"), index=True)
    package_id: Mapped[UUID] = mapped_column(ForeignKey("packages.id"), index=True)
    status: Mapped[EnrollmentStatus] = mapped_column(
        Enum(EnrollmentStatus, name="enrollment_status"), server_default="ACTIVE"
    )
    # Copied from the package at enrollment. No defaults, so a forgotten copy fails
    # (except extra_lesson_rate, where NULL is a valid package value).
    lesson_quota: Mapped[int]
    lesson_duration_min: Mapped[int]
    simulator_quota: Mapped[int]
    agreed_price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    extra_lesson_rate: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    allow_late_cancel_deduction: Mapped[bool]
    includes_road_signs: Mapped[bool]
    includes_theory_classes: Mapped[bool]
    includes_home_pickup: Mapped[bool]
    includes_licence_help: Mapped[bool]
    includes_govt_fee: Mapped[bool]
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]
