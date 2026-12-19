from datetime import UTC, date, datetime
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.db.session import get_db
from app.dependencies.auth import STAFF, get_current_user, learner_access
from app.models import Enrollment, Learner, Package, Reservation, RtoCase, User, Vehicle
from app.models.identity import UserRole
from app.models.onboarding import EnrollmentStatus
from app.models.scheduling import VehicleStatus
from app.models.training import RtoStatus
from app.schemas.rto_cases import (
    LicenceDates,
    PracticeCar,
    RtoCaseCreate,
    RtoCaseOut,
    TestResult,
)
from app.services.automation import SCHOOL_TIMEZONE
from app.services.events import record, tell
from app.services.policies import (
    calculate_licence_eligibility_date,
    get_licence_validity_status,
    resolve_licence_expiry_date,
)

router = APIRouter(prefix="/learners/{learner_id}/rto-cases", tags=["rto cases"])


def _today() -> date:
    return datetime.now(SCHOOL_TIMEZONE).date()


def _out(case: RtoCase) -> RtoCaseOut:
    out = RtoCaseOut.model_validate(case)
    if case.ll_issue_date is not None:
        out.licence = get_licence_validity_status(
            case.ll_issue_date, _today(), case.ll_expiry_date
        )
        out.days_until_expiry = (case.ll_expiry_date - _today()).days
    return out


def _open_case(db: Session, learner: Learner, case_id: UUID) -> RtoCase:
    """Learner first, then case: the same lock order as booking a test."""
    db.refresh(learner, with_for_update=True)
    case = db.scalar(
        select(RtoCase)
        .join(Enrollment, Enrollment.id == RtoCase.enrollment_id)
        .where(RtoCase.id == case_id, Enrollment.learner_id == learner.id)
        .with_for_update(of=RtoCase)
    )
    if case is None:
        raise AppException(404, "RTO case not found.")
    if case.status == RtoStatus.PASSED:
        raise AppException(409, "This learner has already passed.")
    return case


def _not_while_booked(case: RtoCase) -> None:
    if case.status == RtoStatus.TEST_BOOKED:
        raise AppException(409, "Cancel the booked test first.")


@router.post("", status_code=201, summary="Start the RTO case of an enrollment")
def create_case(
    body: RtoCaseCreate,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RtoCaseOut:
    # Locked first, so a double click cannot start two.
    db.refresh(learner, with_for_update=True)
    enrollment = db.get(Enrollment, body.enrollment_id)
    if enrollment is None or enrollment.learner_id != learner.id:
        raise AppException(404, "Enrollment not found.")
    if enrollment.status != EnrollmentStatus.ACTIVE:
        raise AppException(409, "This enrollment is no longer active.")
    if db.scalar(select(RtoCase.id).where(RtoCase.enrollment_id == enrollment.id)):
        raise AppException(409, "This enrollment already has an RTO case.")
    case = RtoCase(enrollment_id=enrollment.id)
    db.add(case)
    db.flush()
    record(db, user, "rto_case.created", case)
    db.commit()
    return _out(case)


@router.get("", summary="List a learner's RTO cases with the licence countdown")
def list_cases(
    learner: Learner = Depends(learner_access(*UserRole)),
    db: Session = Depends(get_db),
) -> list[RtoCaseOut]:
    cases = db.scalars(
        select(RtoCase)
        .join(Enrollment, Enrollment.id == RtoCase.enrollment_id)
        .where(Enrollment.learner_id == learner.id)
        .order_by(RtoCase.created_at)
    )
    return [_out(case) for case in cases]


@router.put("/{case_id}/licence", summary="Record or renew the learner's licence dates")
def set_licence(
    case_id: UUID,
    body: LicenceDates,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RtoCaseOut:
    case = _open_case(db, learner, case_id)
    _not_while_booked(case)
    today = _today()
    if body.issue_date > today:
        raise AppException(422, "The issue date is in the future.")
    eligible = calculate_licence_eligibility_date(body.issue_date)
    expiry = resolve_licence_expiry_date(body.issue_date, body.expiry_date)
    if expiry <= eligible:
        raise AppException(422, "The licence must expire after its 30-day wait.")
    if expiry < today:
        raise AppException(422, "This licence has already expired.")
    case.ll_issue_date = body.issue_date
    case.ll_eligibility_date = eligible
    case.ll_expiry_date = expiry
    case.ll_verified_by = user.id
    case.status = RtoStatus.ELIGIBLE if eligible <= today else RtoStatus.WAITING
    record(
        db,
        user,
        "rto_case.licence_recorded",
        case,
        {"issue_date": str(body.issue_date), "expiry_date": str(expiry)},
    )
    db.commit()
    return _out(case)


@router.put("/{case_id}/practice-car", summary="Set the car used for practice and test")
def set_practice_car(
    case_id: UUID,
    body: PracticeCar,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RtoCaseOut:
    case = _open_case(db, learner, case_id)
    _not_while_booked(case)
    vehicle = db.get(Vehicle, body.vehicle_id)
    if vehicle is None:
        raise AppException(404, "Vehicle not found.")
    if vehicle.status != VehicleStatus.ACTIVE:
        raise AppException(409, "This vehicle is out of service.")
    enrollment = db.get_one(Enrollment, case.enrollment_id)
    package = db.get_one(Package, enrollment.package_id)
    if package.vehicle_type not in (None, vehicle.vehicle_type):
        raise AppException(409, "This vehicle does not match the learner's package.")
    case.assigned_practice_vehicle_id = vehicle.id
    record(
        db,
        user,
        "rto_case.practice_car_set",
        case,
        {"vehicle_id": str(vehicle.id)},
    )
    db.commit()
    return _out(case)


@router.post("/{case_id}/result", summary="Record whether the learner passed the test")
def record_result(
    case_id: UUID,
    body: TestResult,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RtoCaseOut:
    case = _open_case(db, learner, case_id)
    if case.status != RtoStatus.TEST_BOOKED:
        raise AppException(409, "No test is booked.")
    reservation = db.get_one(Reservation, case.rto_duty_reservation_id)
    if reservation.start_at > datetime.now(UTC):
        raise AppException(409, "The test has not started yet.")
    # After a failure, book_rto_duty takes a new test while the licence is valid.
    case.status = RtoStatus.PASSED if body.passed else RtoStatus.FAILED
    audit_id = record(
        db,
        user,
        "rto_case.result_recorded",
        case,
        # The case points to its latest test only, so the audit row keeps this one.
        {"passed": body.passed, "reservation_id": str(reservation.id)},
    )
    tell(db, audit_id, learner, "rto_passed" if body.passed else "rto_failed")
    db.commit()
    return _out(case)
