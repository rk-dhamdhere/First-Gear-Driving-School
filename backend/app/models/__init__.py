"""Importing this package registers every table on Base.metadata."""

from app.models.finance import (
    InstructorTimeEntry,
    Invoice,
    Payment,
    PaymentAdjustment,
    PayrollRun,
)
from app.models.fleet import (
    BreakdownIncident,
    FuelLog,
    TrafficFine,
    VehicleMaintenanceLog,
)
from app.models.identity import OtpSession, ParentLearnerLink, User
from app.models.onboarding import Enrollment, Learner, LearnerDocument, Package
from app.models.reliability import (
    AuditEvent,
    FollowUpLog,
    Notification,
    OutboxEvent,
)
from app.models.scheduling import Instructor, Reservation, Simulator, Vehicle
from app.models.training import (
    Lesson,
    LessonScorecard,
    MockTestAttempt,
    RtoCase,
    SimulatorSession,
)

__all__ = [
    "AuditEvent",
    "BreakdownIncident",
    "Enrollment",
    "FollowUpLog",
    "FuelLog",
    "Instructor",
    "InstructorTimeEntry",
    "Invoice",
    "Learner",
    "LearnerDocument",
    "Lesson",
    "LessonScorecard",
    "MockTestAttempt",
    "Notification",
    "OtpSession",
    "OutboxEvent",
    "Package",
    "ParentLearnerLink",
    "Payment",
    "PaymentAdjustment",
    "PayrollRun",
    "Reservation",
    "RtoCase",
    "Simulator",
    "SimulatorSession",
    "TrafficFine",
    "User",
    "Vehicle",
    "VehicleMaintenanceLog",
]
