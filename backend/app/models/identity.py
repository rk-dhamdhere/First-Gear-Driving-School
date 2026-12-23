from datetime import datetime
from enum import StrEnum
from uuid import UUID

from sqlalchemy import CheckConstraint, Enum, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAt, UpdatedAt, UuidPk

# One format (E.164, e.g. +919876543210), so UNIQUE really catches the same number twice.
PHONE_IS_E164 = r"phone ~ '^\+[1-9][0-9]{7,14}$'"


class UserRole(StrEnum):
    OWNER = "OWNER"
    OFFICER = "OFFICER"
    INSTRUCTOR = "INSTRUCTOR"
    LEARNER = "LEARNER"
    PARENT = "PARENT"


class User(Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint(PHONE_IS_E164, name="phone_e164"),)

    id: Mapped[UuidPk]
    full_name: Mapped[str] = mapped_column(String(200))
    phone: Mapped[str] = mapped_column(String(16), unique=True)
    # For messages, not for login. A learner's address is on their learner record.
    email: Mapped[str | None] = mapped_column(String(320))
    role: Mapped[UserRole] = mapped_column(Enum(UserRole, name="user_role"))
    is_active: Mapped[bool] = mapped_column(server_default=text("true"))
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[UpdatedAt]


class OtpSession(Base):
    __tablename__ = "otp_sessions"
    __table_args__ = (
        CheckConstraint(PHONE_IS_E164, name="phone_e164"),
        CheckConstraint("attempts >= 0", name="attempts_non_negative"),
        Index(None, "phone", "created_at"),
    )

    id: Mapped[UuidPk]
    # Phone, not user_id: a code can be requested before an account exists.
    phone: Mapped[str] = mapped_column(String(16))
    otp_hash: Mapped[str] = mapped_column(String(255))
    expires_at: Mapped[datetime]
    attempts: Mapped[int] = mapped_column(server_default=text("0"))
    consumed_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]


class ParentLearnerLink(Base):
    __tablename__ = "parent_learner_links"
    __table_args__ = (
        CheckConstraint(
            "consent_granted_by_learner = (consent_timestamp IS NOT NULL)",
            name="consent_has_timestamp",
        ),
        # A revoked link stays as history; the parent can be linked again.
        Index(
            "uq_parent_learner_links_active",
            "parent_user_id",
            "learner_id",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    id: Mapped[UuidPk]
    parent_user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    learner_id: Mapped[UUID] = mapped_column(ForeignKey("learners.id"), index=True)
    consent_granted_by_learner: Mapped[bool] = mapped_column(
        server_default=text("false")
    )
    consent_timestamp: Mapped[datetime | None]
    revoked_at: Mapped[datetime | None]
    created_at: Mapped[CreatedAt]
