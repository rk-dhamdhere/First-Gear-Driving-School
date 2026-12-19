"""Importing this package registers every table on Base.metadata."""

from app.models.finance import (
    InstructorTimeEntry,
    Invoice,
    Payment,
    PaymentAdjustment,
    PaymentLink,
    PayrollRun,
)
from app.models.fleet import (
    BreakdownIncident,
    FuelLog,
    ImpactAlert,
    TelemetryPing,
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
from app.models.scheduling import (
    Instructor,
    Reservation,
    Simulator,
    Vehicle,
    WaitlistEntry,
    WaitlistOffer,
)
from app.models.training import (
    CourseSignOff,
    DrivingPassport,
    Lesson,
    LessonProof,
    LessonScorecard,
    MockTestAttempt,
    ReadinessScore,
    ReadinessWeights,
    RtoCase,
    SimulatorSession,
)

__all__ = [
    "AuditEvent",
    "BreakdownIncident",
    "CourseSignOff",
    "DrivingPassport",
    "Enrollment",
    "FollowUpLog",
    "FuelLog",
    "ImpactAlert",
    "Instructor",
    "InstructorTimeEntry",
    "Invoice",
    "Learner",
    "LearnerDocument",
    "Lesson",
    "LessonProof",
    "LessonScorecard",
    "MockTestAttempt",
    "Notification",
    "OtpSession",
    "OutboxEvent",
    "Package",
    "ParentLearnerLink",
    "Payment",
    "PaymentAdjustment",
    "PaymentLink",
    "PayrollRun",
    "ReadinessScore",
    "ReadinessWeights",
    "Reservation",
    "RtoCase",
    "Simulator",
    "SimulatorSession",
    "TelemetryPing",
    "TrafficFine",
    "User",
    "Vehicle",
    "VehicleMaintenanceLog",
    "WaitlistEntry",
    "WaitlistOffer",
]
