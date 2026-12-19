"""Importing this package registers every table on Base.metadata."""

from app.models.identity import OtpSession, ParentLearnerLink, User
from app.models.onboarding import Enrollment, Learner, LearnerDocument, Package
from app.models.reliability import AuditEvent, OutboxEvent

__all__ = [
    "AuditEvent",
    "Enrollment",
    "Learner",
    "LearnerDocument",
    "OtpSession",
    "OutboxEvent",
    "Package",
    "ParentLearnerLink",
    "User",
]
