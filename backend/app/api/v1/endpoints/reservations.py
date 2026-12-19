from datetime import UTC, date, datetime, time, timedelta
from typing import Any, NamedTuple
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.core.config import settings
from app.db.session import get_db
from app.dependencies.auth import (
    STAFF,
    get_current_user,
    learner_access,
    require_roles,
    visible_learners,
)
from app.models import (
    Enrollment,
    Instructor,
    Learner,
    Lesson,
    Package,
    Reservation,
    RtoCase,
    Simulator,
    SimulatorSession,
    User,
    Vehicle,
)
from app.models.identity import UserRole
from app.models.onboarding import EnrollmentStatus, LearnerStatus, VehicleType
from app.models.scheduling import ReservationType
from app.models.training import LessonType, PickupMode, RtoStatus, SessionStatus
from app.schemas.reservations import (
    BlockCreate,
    Cancel,
    LessonCreate,
    LessonOut,
    Reschedule,
    ReservationOut,
    RtoDutyCreate,
    SimulatorSessionCreate,
    SlotOut,
)
from app.services.automation import SCHOOL_TIMEZONE, slot_text
from app.services.booking import (
    OPENS,
    Booking,
    booked_for,
    check_booking,
    find_free_slots,
    flush_booking,
    lessons_left,
)
from app.services.events import record, tell
from app.services.lesson_proofs import EARLY_START
from app.services.learners import change_status
from app.services.policies import should_deduct_quota_for_cancellation

router = APIRouter(tags=["reservations"])

BOOKING_ROLES = (*STAFF, UserRole.LEARNER, UserRole.PARENT)
TRIAL_LENGTH_MIN = 30
SIMULATOR_LENGTH_MIN = settings.simulator_session_minutes
DEFAULT_BUFFER_MIN = settings.default_turnaround_buffer_minutes
# The most the school allows: the drive to a home takes longer than a turnaround.
HOME_BUFFER_MIN = 30
RECURRING_DAYS = 5
# Learners and parents book and move lessons at least this long before the start.
SELF_SERVICE_NOTICE = timedelta(hours=3)
MAX_TIMETABLE_DAYS = 31


def _not_before(user: User) -> datetime:
    now = datetime.now(UTC)
    return now if user.role in STAFF else now + SELF_SERVICE_NOTICE


def _out(reservation: Reservation, lesson: Lesson | None = None) -> ReservationOut:
    out = ReservationOut.model_validate(reservation)
    out.lesson = LessonOut.model_validate(lesson) if lesson else None
    return out


def _slot(reservation: Reservation) -> dict[str, Any]:
    slot = {
        "start_at": reservation.start_at.astimezone(UTC).isoformat(),
        "end_at": reservation.end_at.astimezone(UTC).isoformat(),
    }
    for field in ("vehicle_id", "instructor_id", "simulator_id"):
        if value := getattr(reservation, field):
            slot[field] = str(value)
    return slot


def _what(reservation: Reservation) -> str:
    return {
        ReservationType.LESSON: "driving lesson",
        ReservationType.SIMULATOR: "simulator session",
        ReservationType.RTO_DUTY: "RTO driving test",
    }[reservation.reservation_type]


def _refs(reservation: Reservation, lesson: Lesson | None) -> dict[str, Any]:
    """Lets the outbox drop the message if the lesson changes before it is sent."""
    if lesson is None:
        return {}
    start_at = reservation.start_at.astimezone(UTC).isoformat()
    return {"lesson_id": lesson.id, "start_at": start_at}


def _reserve(
    db: Session, booking: Booking, reservation_type: ReservationType
) -> Reservation:
    check_booking(db, booking)
    reservation = Reservation(
        reservation_type=reservation_type,
        vehicle_id=booking.vehicle_id,
        instructor_id=booking.instructor_id,
        simulator_id=booking.simulator_id,
        start_at=booking.start_at,
        end_at=booking.end_at,
        travel_buffer_min=booking.buffer_min,
    )
    db.add(reservation)
    flush_booking(db, booking)
    return reservation


def _confirm(
    db: Session,
    user: User,
    learner: Learner,
    action: str,
    reservation: Reservation,
    lesson: Lesson | None = None,
) -> None:
    audit_id = record(db, user, action, reservation, _slot(reservation))
    tell(
        db,
        audit_id,
        learner,
        "booking_confirmed",
        _refs(reservation, lesson),
        what=_what(reservation),
        start=slot_text(reservation.start_at),
    )


def _active_enrollment(
    db: Session, learner: Learner, enrollment_id: UUID
) -> Enrollment:
    enrollment = db.get(Enrollment, enrollment_id)
    if enrollment is None or enrollment.learner_id != learner.id:
        raise AppException(404, "Enrollment not found.")
    if enrollment.status != EnrollmentStatus.ACTIVE:
        raise AppException(409, "This enrollment is no longer active.")
    return enrollment


def _check_vehicle_type(
    db: Session, package: Package, vehicle_id: UUID | None
) -> None:
    vehicle = db.get(Vehicle, vehicle_id) if vehicle_id else None
    if vehicle and package.vehicle_type not in (None, vehicle.vehicle_type):
        raise AppException(409, "This vehicle does not match the learner's package.")


def _lesson_type(
    db: Session, learner: Learner, body: LessonCreate, enrollment: Enrollment | None
) -> LessonType:
    if enrollment is None:
        if learner.status not in (LearnerStatus.ENQUIRY, LearnerStatus.TRIAL):
            raise AppException(409, "Only a new learner can book a trial lesson.")
        if db.scalar(
            select(Lesson.id).where(
                Lesson.learner_id == learner.id,
                Lesson.lesson_type == LessonType.TRIAL,
                Lesson.status != SessionStatus.CANCELLED,
            )
        ):
            raise AppException(409, "This learner already has a trial lesson.")
        return LessonType.TRIAL

    package = db.get_one(Package, enrollment.package_id)
    _check_vehicle_type(db, package, body.vehicle_id)
    if body.extra:
        if enrollment.extra_lesson_rate is None:
            raise AppException(409, "This package has no rate for extra lessons.")
        return LessonType.EXTRA
    if lessons_left(db, enrollment) <= 0:
        raise AppException(409, "All lessons in this package are used or booked.")
    return LessonType.REFRESHER if package.vehicle_type is None else LessonType.COURSE


def _pickup(
    user: User, learner: Learner, body: LessonCreate, enrollment: Enrollment | None
) -> tuple[str | None, int]:
    """The home address, if any, and the travel time to keep free afterwards."""
    if body.travel_buffer_min is not None and user.role not in STAFF:
        raise AppException(403, "Only the office can set the travel time.")
    if body.pickup_mode == PickupMode.SCHOOL:
        return None, body.travel_buffer_min or DEFAULT_BUFFER_MIN
    if enrollment is not None and not enrollment.includes_home_pickup:
        raise AppException(409, "This package does not include home pickup.")
    address = body.pickup_address or learner.pickup_location
    if not address:
        raise AppException(422, "Give a pickup_address for a home pickup.")
    return address, body.travel_buffer_min or HOME_BUFFER_MIN


def _add_lesson(
    db: Session, user: User, learner: Learner, body: LessonCreate
) -> ReservationOut:
    """Lock the learner first. The caller commits."""
    if body.extra and user.role not in STAFF:
        raise AppException(403, "Ask the office to book an extra lesson.")
    enrollment = (
        _active_enrollment(db, learner, body.enrollment_id)
        if body.enrollment_id
        else None
    )
    lesson_type = _lesson_type(db, learner, body, enrollment)
    address, buffer_min = _pickup(user, learner, body, enrollment)
    minutes = enrollment.lesson_duration_min if enrollment else TRIAL_LENGTH_MIN
    booking = Booking(
        learner_id=learner.id,
        vehicle_id=body.vehicle_id,
        instructor_id=body.instructor_id,
        start_at=body.start_at,
        end_at=body.start_at + timedelta(minutes=minutes),
        buffer_min=buffer_min,
        not_before=_not_before(user),
        wants_woman_instructor=learner.wants_woman_instructor,
    )
    reservation = _reserve(db, booking, ReservationType.LESSON)
    lesson = Lesson(
        reservation_id=reservation.id,
        learner_id=learner.id,
        enrollment_id=body.enrollment_id,
        lesson_type=lesson_type,
        pickup_mode=body.pickup_mode,
        pickup_address=address,
    )
    db.add(lesson)
    db.flush()
    if lesson_type == LessonType.TRIAL:
        change_status(db, user, learner, LearnerStatus.TRIAL)
    _confirm(db, user, learner, "lesson.booked", reservation, lesson)
    return _out(reservation, lesson)


@router.post(
    "/learners/{learner_id}/lessons", status_code=201, summary="Book a lesson"
)
def book_lesson(
    body: LessonCreate,
    learner: Learner = Depends(learner_access(*BOOKING_ROLES)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReservationOut:
    # One booking at a time per learner, so overlap and quota checks hold.
    db.refresh(learner, with_for_update=True)
    booked = _add_lesson(db, user, learner, body)
    db.commit()
    return booked


@router.post(
    "/learners/{learner_id}/lessons/recurring",
    status_code=201,
    summary="Book the same time on 5 days in a row, or nothing",
)
def book_recurring_lessons(
    body: LessonCreate,
    learner: Learner = Depends(learner_access(*BOOKING_ROLES)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ReservationOut]:
    """`start_at` is the first lesson. A refusal names the day that does not fit."""
    if body.enrollment_id is None:
        raise AppException(422, "Recurring lessons need an enrollment_id.")
    db.refresh(learner, with_for_update=True)
    booked = []
    for day in range(RECURRING_DAYS):
        start_at = body.start_at + timedelta(days=day)
        try:
            booked.append(
                _add_lesson(
                    db, user, learner, body.model_copy(update={"start_at": start_at})
                )
            )
        except AppException as exc:
            # Nothing is committed yet, so the earlier days are dropped too.
            exc.message = f"{slot_text(start_at)}: {exc.message}"
            raise
    db.commit()
    return booked


@router.post("/bookings", status_code=201, summary="Create a lesson booking")
def create_booking(
    body: LessonCreate,
    user: User = Depends(require_roles(*BOOKING_ROLES)),
    db: Session = Depends(get_db),
) -> ReservationOut:
    if body.learner_id is not None:
        learner = db.scalar(visible_learners(user).where(Learner.id == body.learner_id))
    elif user.role == UserRole.LEARNER:
        learner = db.scalar(select(Learner).where(Learner.user_id == user.id))
    else:
        raise AppException(422, "learner_id is required.")
    if learner is None:
        raise AppException(403, "You do not have access to this learner.")
    return book_lesson(body, learner, user, db)


def _check_test_date(case: RtoCase, start_at: datetime) -> None:
    if case.ll_issue_date is None:
        raise AppException(409, "The learner's licence dates are not recorded yet.")
    if datetime.now(SCHOOL_TIMEZONE).date() < case.ll_eligibility_date:
        raise AppException(
            409, f"A test can be booked from {case.ll_eligibility_date}."
        )
    if start_at > _expiry(case):
        raise AppException(
            409, f"The learner's licence expires on {case.ll_expiry_date}."
        )


def _expiry(case: RtoCase) -> datetime:
    """The licence is valid until the end of its last day."""
    return datetime.combine(case.ll_expiry_date, time.max, SCHOOL_TIMEZONE)


@router.post(
    "/learners/{learner_id}/rto-duty",
    status_code=201,
    summary="Book the RTO test in the learner's practice car",
)
def book_rto_duty(
    body: RtoDutyCreate,
    learner: Learner = Depends(learner_access(*STAFF)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReservationOut:
    db.refresh(learner, with_for_update=True)
    enrollment = _active_enrollment(db, learner, body.enrollment_id)
    case = db.scalar(
        select(RtoCase).where(RtoCase.enrollment_id == enrollment.id).with_for_update()
    )
    if case is None:
        raise AppException(404, "This enrollment has no RTO case.")
    if case.status not in (
        RtoStatus.WAITING,
        RtoStatus.ELIGIBLE,
        RtoStatus.FAILED,
    ):
        raise AppException(409, f"A test cannot be booked while {case.status}.")
    if case.assigned_practice_vehicle_id is None:
        raise AppException(409, "Assign the learner's practice car first.")
    _check_test_date(case, body.start_at)
    booking = Booking(
        learner_id=learner.id,
        vehicle_id=case.assigned_practice_vehicle_id,
        instructor_id=body.instructor_id,
        start_at=body.start_at,
        end_at=body.start_at + timedelta(minutes=body.duration_min),
        buffer_min=body.travel_buffer_min,
        not_before=_not_before(user),
        not_after=_expiry(case),
        fixed=("vehicle_id",),
        wants_woman_instructor=learner.wants_woman_instructor,
    )
    reservation = _reserve(db, booking, ReservationType.RTO_DUTY)
    case.rto_duty_reservation_id = reservation.id
    case.status = RtoStatus.TEST_BOOKED
    _confirm(db, user, learner, "rto_duty.booked", reservation)
    db.commit()
    return _out(reservation)


@router.post("/rto-duty", status_code=201, summary="Create an RTO duty resource block")
def create_rto_duty(
    body: RtoDutyCreate,
    user: User = Depends(require_roles(*STAFF)),
    db: Session = Depends(get_db),
) -> ReservationOut:
    if body.learner_id is None:
        raise AppException(422, "learner_id is required.")
    learner = db.get(Learner, body.learner_id)
    if learner is None:
        raise AppException(404, "Learner not found.")
    db.refresh(learner, with_for_update=True)
    enrollment = _active_enrollment(db, learner, body.enrollment_id)
    case = db.scalar(
        select(RtoCase).where(RtoCase.enrollment_id == enrollment.id).with_for_update()
    )
    if case is None:
        raise AppException(404, "This enrollment has no RTO case.")
    if case.status not in (RtoStatus.WAITING, RtoStatus.ELIGIBLE, RtoStatus.FAILED):
        raise AppException(409, f"A test cannot be booked while {case.status}.")
    if case.assigned_practice_vehicle_id is None:
        raise AppException(409, "Assign the learner's practice car first.")
    _check_test_date(case, body.start_at)
    booking = Booking(
        learner_id=learner.id,
        vehicle_id=case.assigned_practice_vehicle_id,
        instructor_id=body.instructor_id,
        start_at=body.start_at,
        end_at=body.start_at + timedelta(minutes=body.duration_min),
        buffer_min=body.travel_buffer_min,
        not_before=_not_before(user),
        not_after=_expiry(case),
        fixed=("vehicle_id",),
        wants_woman_instructor=learner.wants_woman_instructor,
    )
    reservation = _reserve(db, booking, ReservationType.RTO_DUTY)
    case.rto_duty_reservation_id = reservation.id
    case.status = RtoStatus.TEST_BOOKED
    _confirm(db, user, learner, "rto_duty.booked", reservation)
    db.commit()
    return _out(reservation)


@router.post(
    "/learners/{learner_id}/simulator-sessions",
    status_code=201,
    summary="Book a simulator session from the package",
)
def book_simulator_session(
    body: SimulatorSessionCreate,
    learner: Learner = Depends(learner_access(*BOOKING_ROLES)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReservationOut:
    db.refresh(learner, with_for_update=True)
    enrollment = _active_enrollment(db, learner, body.enrollment_id)
    used = db.scalar(
        select(func.count()).where(
            SimulatorSession.enrollment_id == enrollment.id,
            SimulatorSession.status != SessionStatus.CANCELLED,
        )
    )
    if used >= enrollment.simulator_quota:
        raise AppException(409, "No simulator sessions are left in this package.")
    booking = Booking(
        learner_id=learner.id,
        simulator_id=body.simulator_id,
        on_simulator=True,
        start_at=body.start_at,
        end_at=body.start_at + timedelta(minutes=SIMULATOR_LENGTH_MIN),
        not_before=_not_before(user),
    )
    reservation = _reserve(db, booking, ReservationType.SIMULATOR)
    db.add(SimulatorSession(reservation_id=reservation.id, enrollment_id=enrollment.id))
    _confirm(db, user, learner, "simulator_session.booked", reservation)
    db.commit()
    return _out(reservation)


@router.post("/simulator/bookings", status_code=201, summary="Book a simulator session")
def create_simulator_booking(
    body: SimulatorSessionCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReservationOut:
    if body.learner_id is None:
        if user.role == UserRole.LEARNER:
            learner = db.scalar(select(Learner).where(Learner.user_id == user.id))
        else:
            raise AppException(422, "learner_id is required.")
    else:
        learner = db.scalar(visible_learners(user).where(Learner.id == body.learner_id))
    if learner is None:
        raise AppException(403, "You do not have access to this learner.")
    db.refresh(learner, with_for_update=True)
    enrollment = _active_enrollment(db, learner, body.enrollment_id)
    used = db.scalar(
        select(func.count()).where(
            SimulatorSession.enrollment_id == enrollment.id,
            SimulatorSession.status != SessionStatus.CANCELLED,
        )
    )
    if used >= enrollment.simulator_quota:
        raise AppException(409, "No simulator sessions are left in this package.")
    booking = Booking(
        learner_id=learner.id,
        simulator_id=body.simulator_id,
        on_simulator=True,
        start_at=body.start_at,
        end_at=body.start_at + timedelta(minutes=SIMULATOR_LENGTH_MIN),
        not_before=_not_before(user),
    )
    reservation = _reserve(db, booking, ReservationType.SIMULATOR)
    db.add(SimulatorSession(reservation_id=reservation.id, enrollment_id=enrollment.id))
    _confirm(db, user, learner, "simulator_session.booked", reservation)
    db.commit()
    return _out(reservation)


def _free_slots(
    db: Session,
    user: User,
    learner: Learner,
    enrollment: Enrollment | None,
    day: date,
    *,
    on_simulator: bool,
    vehicle_type: VehicleType | None,
    vehicle_id: UUID | None,
    instructor_id: UUID | None,
    wants_woman_instructor: bool | None,
    pickup_mode: PickupMode,
) -> tuple[int, list[dict[str, Any]]]:
    """The lesson length and the free slots of one day."""
    minutes = enrollment.lesson_duration_min if enrollment else TRIAL_LENGTH_MIN
    vehicle_type = vehicle_type or learner.vehicle_pref
    if enrollment is not None:
        package = db.get_one(Package, enrollment.package_id)
        _check_vehicle_type(db, package, vehicle_id)
        # A refresher fits any vehicle, so there the learner's choice counts.
        vehicle_type = package.vehicle_type or vehicle_type
    if on_simulator:
        minutes = SIMULATOR_LENGTH_MIN
    if (vehicle_id and db.get(Vehicle, vehicle_id) is None) or (
        instructor_id and db.get(Instructor, instructor_id) is None
    ):
        raise AppException(404, "Vehicle or instructor not found.")
    if wants_woman_instructor is None:
        wants_woman_instructor = learner.wants_woman_instructor
    buffer_min = (
        HOME_BUFFER_MIN if pickup_mode == PickupMode.HOME else DEFAULT_BUFFER_MIN
    )
    opening = datetime.combine(day, OPENS, SCHOOL_TIMEZONE)
    chosen = {"vehicle_id": vehicle_id, "instructor_id": instructor_id}
    booking = Booking(
        learner_id=learner.id,
        start_at=opening,
        end_at=opening + timedelta(minutes=minutes),
        not_before=_not_before(user),
        buffer_min=0 if on_simulator else buffer_min,
        on_simulator=on_simulator,
        vehicle_type=vehicle_type,
        **chosen,
        fixed=tuple(field for field, value in chosen.items() if value),
        wants_woman_instructor=wants_woman_instructor,
    )
    return minutes, find_free_slots(db, booking, days=0, limit=None)


@router.get(
    "/learners/{learner_id}/free-slots", summary="Start times the learner can book"
)
def list_free_slots(
    day: date,
    enrollment_id: UUID | None = None,
    on_simulator: bool = False,
    vehicle_type: VehicleType | None = None,
    vehicle_id: UUID | None = None,
    instructor_id: UUID | None = None,
    wants_woman_instructor: bool | None = None,
    pickup_mode: PickupMode = PickupMode.SCHOOL,
    learner: Learner = Depends(learner_access(*BOOKING_ROLES)),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SlotOut]:
    """For a trial, leave out `enrollment_id`. Each slot names one free choice."""
    enrollment = (
        _active_enrollment(db, learner, enrollment_id) if enrollment_id else None
    )
    _, slots = _free_slots(
        db,
        user,
        learner,
        enrollment,
        day,
        on_simulator=on_simulator,
        vehicle_type=vehicle_type,
        vehicle_id=vehicle_id,
        instructor_id=instructor_id,
        wants_woman_instructor=wants_woman_instructor,
        pickup_mode=pickup_mode,
    )
    return slots


@router.get("/availability", summary="Find resource-conflict-free availability")
def availability(
    date: date,
    enrollment_id: UUID | None = None,
    learner_id: UUID | None = None,
    vehicle_type: VehicleType | None = None,
    vehicle_id: UUID | None = None,
    instructor_id: UUID | None = None,
    wants_woman_instructor: bool | None = None,
    pickup_mode: PickupMode = PickupMode.SCHOOL,
    on_simulator: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if enrollment_id is not None:
        enrollment = db.get(Enrollment, enrollment_id)
        if enrollment is None:
            raise AppException(404, "Enrollment not found.")
        learner = db.get(Learner, enrollment.learner_id)
        if learner is None:
            raise AppException(404, "Learner not found.")
        if learner_id is not None and learner_id != learner.id:
            raise AppException(403, "The enrollment belongs to another learner.")
    elif learner_id is not None:
        learner = db.scalar(visible_learners(user).where(Learner.id == learner_id))
        if learner is None:
            raise AppException(403, "You do not have access to this learner.")
        enrollment = None
    else:
        if user.role == UserRole.LEARNER:
            learner = db.scalar(select(Learner).where(Learner.user_id == user.id))
        elif user.role == UserRole.PARENT:
            learner = None
        else:
            learner = None
        if learner is None:
            raise AppException(422, "Provide learner_id or enrollment_id.")
        enrollment = None

    if user.role not in STAFF:
        permitted = db.scalar(visible_learners(user).where(Learner.id == learner.id))
        if permitted is None:
            raise AppException(403, "You do not have access to this learner.")

    if on_simulator and enrollment is None:
        raise AppException(422, "Simulator availability requires an enrollment.")
    minutes, slots = _free_slots(
        db,
        user,
        learner,
        enrollment,
        date,
        on_simulator=on_simulator,
        vehicle_type=vehicle_type,
        vehicle_id=vehicle_id,
        instructor_id=instructor_id,
        wants_woman_instructor=wants_woman_instructor,
        pickup_mode=pickup_mode,
    )
    return {
        "success": True,
        "data": {
            "date": date.isoformat(),
            "timezone": "Asia/Kolkata",
            "lesson_duration_minutes": minutes,
            "available_slots": slots,
        },
    }


@router.post(
    "/reservations", status_code=201, summary="Block a vehicle, simulator or instructor"
)
def create_block(
    body: BlockCreate,
    user: User = Depends(require_roles(*STAFF)),
    db: Session = Depends(get_db),
) -> ReservationOut:
    for model, resource_id in (
        (Vehicle, body.vehicle_id),
        (Simulator, body.simulator_id),
        (Instructor, body.instructor_id),
    ):
        if resource_id is not None and db.get(model, resource_id) is None:
            raise AppException(404, f"{model.__name__} not found.")
    reservation = Reservation(**body.model_dump(), travel_buffer_min=0)
    db.add(reservation)
    flush_booking(db, None)
    record(
        db,
        user,
        "reservation.blocked",
        reservation,
        body.model_dump(mode="json", exclude_none=True),
    )
    db.commit()
    return _out(reservation)


@router.get("/reservations", summary="Timetable of what the user may see")
def list_reservations(
    from_date: date,
    to_date: date,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ReservationOut]:
    if not 0 <= (to_date - from_date).days < MAX_TIMETABLE_DAYS:
        raise AppException(422, f"Ask for 1 to {MAX_TIMETABLE_DAYS} days.")
    rows = (
        select(Reservation, Lesson)
        .outerjoin(Lesson, Lesson.reservation_id == Reservation.id)
        .where(
            Reservation.is_active,
            Reservation.start_at
            < datetime.combine(to_date, time.min, SCHOOL_TIMEZONE) + timedelta(days=1),
            Reservation.end_at > datetime.combine(from_date, time.min, SCHOOL_TIMEZONE),
        )
        .order_by(Reservation.start_at, Reservation.id)
    )
    if user.role == UserRole.INSTRUCTOR:
        mine = select(Instructor.id).where(Instructor.user_id == user.id)
        rows = rows.where(Reservation.instructor_id.in_(mine))
    elif user.role not in STAFF:
        rows = rows.where(
            booked_for(visible_learners(user).with_only_columns(Learner.id))
        )
    return [_out(reservation, lesson) for reservation, lesson in db.execute(rows)]


@router.get("/schedule", summary="Calendar-friendly booking schedule")
def schedule(
    start_date: date,
    end_date: date,
    status: SessionStatus | None = None,
    instructor_id: UUID | None = None,
    vehicle_id: UUID | None = None,
    learner_id: UUID | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if not 0 <= (end_date - start_date).days < MAX_TIMETABLE_DAYS:
        raise AppException(422, f"Ask for 1 to {MAX_TIMETABLE_DAYS} days.")
    rows = (
        select(Reservation, Lesson)
        .outerjoin(Lesson, Lesson.reservation_id == Reservation.id)
        .where(
            Reservation.is_active,
            Reservation.start_at
            < datetime.combine(end_date, time.min, SCHOOL_TIMEZONE) + timedelta(days=1),
            Reservation.end_at
            > datetime.combine(start_date, time.min, SCHOOL_TIMEZONE),
        )
        .order_by(Reservation.start_at, Reservation.id)
    )
    if status is not None:
        rows = rows.outerjoin(
            SimulatorSession, SimulatorSession.reservation_id == Reservation.id
        ).where(
            or_(Lesson.status == status, SimulatorSession.status == status)
        )
    if instructor_id is not None:
        rows = rows.where(Reservation.instructor_id == instructor_id)
    if vehicle_id is not None:
        rows = rows.where(Reservation.vehicle_id == vehicle_id)
    if learner_id is not None:
        rows = rows.where(booked_for([learner_id]))
    if user.role == UserRole.INSTRUCTOR:
        rows = rows.where(
            Reservation.instructor_id.in_(
                select(Instructor.id).where(Instructor.user_id == user.id)
            )
        )
    elif user.role not in STAFF:
        rows = rows.where(
            booked_for(visible_learners(user).with_only_columns(Learner.id))
        )
    events = []
    for reservation, lesson in db.execute(rows):
        events.append(
            {
                "id": str(reservation.id),
                "title": "Simulator Session"
                if reservation.reservation_type == ReservationType.SIMULATOR
                else "RTO Duty"
                if reservation.reservation_type == ReservationType.RTO_DUTY
                else "Car Lesson",
                "start": reservation.start_at.astimezone(UTC).isoformat(),
                "end": reservation.end_at.astimezone(UTC).isoformat(),
                "resource": {
                    "vehicle_id": str(reservation.vehicle_id)
                    if reservation.vehicle_id
                    else None,
                    "instructor_id": str(reservation.instructor_id)
                    if reservation.instructor_id
                    else None,
                    "simulator_id": str(reservation.simulator_id)
                    if reservation.simulator_id
                    else None,
                },
                "status": lesson.status if lesson else "BLOCKED",
            }
        )
    return {"timezone": "Asia/Kolkata", "events": events}


class Target(NamedTuple):
    """A reservation and whatever it was made for. A block has none of these."""

    reservation: Reservation
    learner: Learner | None
    lesson: Lesson | None
    case: RtoCase | None
    session: SimulatorSession | None


def _lock_for_change(db: Session, user: User, reservation_id: UUID) -> Target:
    """Learner first, then reservation: the same lock order as booking."""
    lesson = db.scalar(select(Lesson).where(Lesson.reservation_id == reservation_id))
    case = db.scalar(
        select(RtoCase).where(RtoCase.rto_duty_reservation_id == reservation_id)
    )
    session = db.scalar(
        select(SimulatorSession).where(
            SimulatorSession.reservation_id == reservation_id
        )
    )
    learner_id = lesson.learner_id if lesson else None
    if enrolled := case or session:
        learner_id = db.get_one(Enrollment, enrolled.enrollment_id).learner_id
    if user.role not in STAFF and (
        (lesson is None and session is None)
        or db.scalar(visible_learners(user).where(Learner.id == learner_id)) is None
    ):
        raise AppException(403, "You do not have access to this booking.")
    learner = None
    if learner_id is not None:
        learner = db.get_one(Learner, learner_id)
        db.refresh(learner, with_for_update=True)
    reservation = db.get(Reservation, reservation_id, with_for_update=True)
    if reservation is None:
        raise AppException(404, "Reservation not found.")
    for row in filter(None, (lesson, case, session)):
        db.refresh(row)
    if not reservation.is_active:
        raise AppException(409, "This booking is already cancelled.")
    for row in filter(None, (lesson, session)):
        if row.status != SessionStatus.BOOKED:
            raise AppException(409, f"This booking is already {row.status}.")
    # A block may be moved or lifted while it runs; a learner's booking may not.
    if learner is not None and reservation.start_at <= datetime.now(UTC):
        raise AppException(409, "This booking has already started.")
    return Target(reservation, learner, lesson, case, session)


@router.get("/reservations/{reservation_id}", summary="Retrieve a booking")
@router.get("/bookings/{reservation_id}", summary="Retrieve a booking")
def get_booking(
    reservation_id: UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReservationOut:
    reservation = db.get(Reservation, reservation_id)
    if reservation is None:
        raise AppException(404, "Reservation not found.")
    lesson = db.scalar(
        select(Lesson).where(Lesson.reservation_id == reservation_id)
    )
    if user.role not in STAFF:
        if user.role == UserRole.INSTRUCTOR:
            instructor = db.scalar(
                select(Instructor).where(Instructor.user_id == user.id)
            )
            if instructor is None or reservation.instructor_id != instructor.id:
                raise AppException(403, "You do not have access to this booking.")
        elif lesson is not None:
            learner = db.get(Learner, lesson.learner_id)
            if learner is None or learner.user_id != user.id:
                raise AppException(403, "You do not have access to this booking.")
        else:
            raise AppException(403, "You do not have access to this booking.")
    return _out(reservation, lesson)


def _change_simulator_status(
    db: Session,
    user: User,
    reservation_id: UUID,
    old: SessionStatus,
    new: SessionStatus,
    action: str,
) -> ReservationOut:
    """Lessons go through /lessons/{id}/proofs, with a code or an audited exception."""
    reservation = db.get(Reservation, reservation_id, with_for_update=True)
    if reservation is None or not reservation.is_active:
        raise AppException(404, "Reservation not found.")
    session = db.scalar(
        select(SimulatorSession).where(SimulatorSession.reservation_id == reservation_id)
    )
    if session is None:
        raise AppException(
            409, "Only a simulator session can do this. A lesson needs its proof code."
        )
    if session.status != old:
        raise AppException(409, f"This session is {session.status}.")
    if datetime.now(UTC) < reservation.start_at - EARLY_START:
        raise AppException(409, "It is too early to start this session.")
    session.status = new
    record(db, user, action, reservation, _slot(reservation))
    db.commit()
    return _out(reservation)


@router.post(
    "/reservations/{reservation_id}/start", summary="Start a simulator session"
)
@router.post("/bookings/{reservation_id}/start", summary="Start a simulator session")
def start_booking(
    reservation_id: UUID,
    user: User = Depends(require_roles(*STAFF)),
    db: Session = Depends(get_db),
) -> ReservationOut:
    return _change_simulator_status(
        db,
        user,
        reservation_id,
        SessionStatus.BOOKED,
        SessionStatus.IN_PROGRESS,
        "reservation.started",
    )


@router.post(
    "/reservations/{reservation_id}/complete", summary="Complete a simulator session"
)
@router.post(
    "/bookings/{reservation_id}/complete", summary="Complete a simulator session"
)
def complete_booking(
    reservation_id: UUID,
    user: User = Depends(require_roles(*STAFF)),
    db: Session = Depends(get_db),
) -> ReservationOut:
    return _change_simulator_status(
        db,
        user,
        reservation_id,
        SessionStatus.IN_PROGRESS,
        SessionStatus.COMPLETED,
        "reservation.completed",
    )


@router.patch("/reservations/{reservation_id}/reschedule", summary="Move a booking")
@router.patch("/bookings/{reservation_id}/reschedule", summary="Move a booking")
@router.post("/reservations/{reservation_id}/reschedule", summary="Move a booking")
@router.post("/bookings/{reservation_id}/reschedule", summary="Move a booking")
def reschedule(
    reservation_id: UUID,
    body: Reschedule,
    user: User = Depends(require_roles(*BOOKING_ROLES)),
    db: Session = Depends(get_db),
) -> ReservationOut:
    reservation, learner, lesson, case, session = _lock_for_change(
        db, user, reservation_id
    )
    changes = body.model_dump(exclude_unset=True)
    movable = {"start_at"}
    if lesson is not None:
        movable |= {"vehicle_id", "instructor_id"}
    elif case is not None:
        # Not the vehicle: the test is always taken in the practice car.
        movable |= {"instructor_id"}
    elif session is not None:
        movable |= {"simulator_id"}
    if refused := changes.keys() - movable:
        raise AppException(422, f"Cannot be changed here: {', '.join(sorted(refused))}.")
    if user.role not in STAFF and reservation.start_at < _not_before(user):
        raise AppException(409, "It is too late to move this booking online.")

    before, previous_start = _slot(reservation), reservation.start_at
    new = {
        field: changes.get(field, getattr(reservation, field))
        for field in ("start_at", "vehicle_id", "instructor_id", "simulator_id")
    }
    new["end_at"] = new["start_at"] + (reservation.end_at - reservation.start_at)
    booking = None
    if learner is not None:
        if lesson is not None and lesson.enrollment_id is not None:
            enrollment = db.get_one(Enrollment, lesson.enrollment_id)
            package = db.get_one(Package, enrollment.package_id)
            _check_vehicle_type(db, package, new["vehicle_id"])
        if case is not None:
            _check_test_date(case, new["start_at"])
        booking = Booking(
            learner_id=learner.id,
            **new,
            not_before=_not_before(user),
            not_after=_expiry(case) if case else None,
            buffer_min=reservation.travel_buffer_min,
            on_simulator=session is not None,
            fixed=("vehicle_id",) if case else (),
            wants_woman_instructor=learner.wants_woman_instructor,
            reservation_id=reservation.id,
        )
        check_booking(db, booking)

    for field, value in new.items():
        setattr(reservation, field, value)
    flush_booking(db, booking)
    audit_id = record(
        db,
        user,
        "reservation.rescheduled",
        reservation,
        {"from": before, "to": _slot(reservation)},
    )
    # A change of car alone is announced by the breakdown flow.
    if learner is not None and reservation.start_at != previous_start:
        tell(
            db,
            audit_id,
            learner,
            "booking_moved",
            _refs(reservation, lesson),
            what=_what(reservation),
            previous=slot_text(previous_start),
            start=slot_text(reservation.start_at),
        )
    db.commit()
    return _out(reservation, lesson)


@router.get("/reservations/{reservation_id}/cancel-preview", summary="Preview a cancellation")
@router.get("/bookings/{reservation_id}/cancel-preview", summary="Preview a cancellation")
def cancellation_preview(
    reservation_id: UUID,
    user: User = Depends(require_roles(*BOOKING_ROLES)),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    reservation, learner, lesson, case, session = _lock_for_change(
        db, user, reservation_id
    )
    late = reservation.start_at <= datetime.now(UTC) + timedelta(hours=3)
    quota_deduction = 0
    if lesson is not None and lesson.lesson_type in (
        LessonType.COURSE,
        LessonType.REFRESHER,
    ) and lesson.enrollment_id is not None:
        enrollment = db.get_one(Enrollment, lesson.enrollment_id)
        quota_deduction = (
            1
            if late
            and enrollment.allow_late_cancel_deduction
            and not lesson.quota_deducted
            else 0
        )
    return {
        "booking_id": str(reservation.id),
        "late_cancellation": late,
        "quota_deduction": quota_deduction,
        "confirmation_required": quota_deduction == 1,
        "message": "Cancelling this lesson may deduct one lesson from the enrollment quota."
        if quota_deduction
        else "This cancellation will not deduct a lesson.",
    }


@router.post("/reservations/{reservation_id}/cancel", summary="Cancel a booking")
@router.post("/bookings/{reservation_id}/cancel", summary="Cancel a booking")
def cancel(
    reservation_id: UUID,
    body: Cancel,
    user: User = Depends(require_roles(*BOOKING_ROLES)),
    db: Session = Depends(get_db),
) -> ReservationOut:
    reservation, learner, lesson, case, session = _lock_for_change(
        db, user, reservation_id
    )
    now = datetime.now(UTC)
    details = _slot(reservation)
    reservation.is_active = False
    if lesson is not None:
        lesson.status = SessionStatus.CANCELLED
        lesson.cancelled_at = now
        lesson.cancelled_by_user_id = user.id
        lesson.cancellation_reason = body.reason
        # A trial or extra lesson has no quota to lose.
        if lesson.lesson_type in (LessonType.COURSE, LessonType.REFRESHER) and (
            user.role not in STAFF or body.deduct_lesson
        ):
            enrollment = db.get_one(Enrollment, lesson.enrollment_id)
            lesson.quota_deducted = should_deduct_quota_for_cancellation(
                reservation.start_at,
                now,
                policy_allows_late_deduction=enrollment.allow_late_cancel_deduction,
            )
        details["quota_deducted"] = lesson.quota_deducted
    else:
        details["reason"] = body.reason
    if session is not None:
        session.status = SessionStatus.CANCELLED
    if case is not None:
        case.rto_duty_reservation_id = None
        case.status = RtoStatus.ELIGIBLE
    audit_id = record(db, user, "reservation.cancelled", reservation, details)
    if learner is not None:
        tell(
            db,
            audit_id,
            learner,
            "booking_cancelled",
            what=_what(reservation),
            start=slot_text(reservation.start_at),
            note="It counts as one used lesson, because it was cancelled late."
            if lesson is not None and lesson.quota_deducted
            else "Nothing was deducted from your package.",
        )
    db.commit()
    return _out(reservation, lesson)
