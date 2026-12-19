"""What can be booked. Any signed-in user may ask, so no pay, phone or paper details."""

from datetime import date, datetime, time, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import get_current_user
from app.core.exceptions import AppException
from app.models import Instructor, Simulator, User, Vehicle
from app.models.identity import UserRole
from app.models.scheduling import ShiftType, VehicleStatus
from app.schemas.fleet import InstructorOut, SimulatorOut, VehicleOut
from app.schemas.reservations import InstructorAvailabilityCreate, InstructorShiftUpdate
from app.dependencies.auth import require_roles
from app.services.events import record
from app.services.automation import SCHOOL_TIMEZONE
from app.models import Reservation
from app.models.scheduling import ReservationType

router = APIRouter(tags=["fleet"], dependencies=[Depends(get_current_user)])


@router.get("/vehicles", summary="List the vehicles in service")
def list_vehicles(db: Session = Depends(get_db)) -> list[VehicleOut]:
    return db.scalars(
        select(Vehicle)
        .where(Vehicle.status == VehicleStatus.ACTIVE)
        .order_by(Vehicle.name)
    ).all()


@router.get("/instructors", summary="List the active instructors")
def list_instructors(db: Session = Depends(get_db)) -> list[InstructorOut]:
    return db.execute(
        select(
            Instructor.id,
            User.full_name,
            Instructor.gender,
            Instructor.shift_type,
            Instructor.weekly_off_days,
        )
        .join(User)
        .where(User.is_active)
        .order_by(User.full_name)
    ).all()


@router.get("/instructors/{instructor_id}", summary="Retrieve an instructor profile")
def get_instructor(
    instructor_id: UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InstructorOut:
    instructor = db.get(Instructor, instructor_id)
    if instructor is None:
        raise AppException(404, "Instructor not found.")
    if user.role not in (UserRole.OWNER, UserRole.OFFICER) and (
        user.role != UserRole.INSTRUCTOR or instructor.user_id != user.id
    ):
        raise AppException(403, "You do not have permission to view this instructor.")
    row = db.execute(
        select(
            Instructor.id,
            User.full_name,
            Instructor.gender,
            Instructor.shift_type,
            Instructor.weekly_off_days,
        )
        .join(User)
        .where(Instructor.id == instructor_id)
    ).one_or_none()
    if row is None:
        raise AppException(404, "Instructor not found.")
    return row


@router.post("/instructors/{instructor_id}/shifts", summary="Configure an instructor shift")
def configure_instructor_shift(
    instructor_id: UUID,
    body: InstructorShiftUpdate,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
) -> InstructorOut:
    instructor = db.get(Instructor, instructor_id)
    if instructor is None:
        raise AppException(404, "Instructor not found.")
    before = {
        "shift_type": instructor.shift_type,
        "weekly_off_days": instructor.weekly_off_days,
    }
    instructor.shift_type = ShiftType(body.shift_type)
    instructor.weekly_off_days = body.weekly_off_days
    record(db, user, "instructor.shift.updated", instructor, {"from": before, "to": body.model_dump(mode="json")})
    db.commit()
    db.refresh(instructor)
    linked_user = db.get_one(User, instructor.user_id)
    return InstructorOut(
        id=instructor.id,
        full_name=linked_user.full_name,
        gender=instructor.gender,
        shift_type=instructor.shift_type,
        weekly_off_days=instructor.weekly_off_days,
    )


@router.post("/instructors/{instructor_id}/availability", summary="Record instructor leave or unavailability")
def set_instructor_availability(
    instructor_id: UUID,
    body: InstructorAvailabilityCreate,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
) -> dict:
    instructor = db.get(Instructor, instructor_id)
    if instructor is None:
        raise AppException(404, "Instructor not found.")
    reservation = Reservation(
        reservation_type=ReservationType.INSTRUCTOR_OFF,
        instructor_id=instructor.id,
        start_at=body.start_at,
        end_at=body.end_at,
        travel_buffer_min=0,
    )
    db.add(reservation)
    try:
        db.flush()
    except DBAPIError:
        db.rollback()
        raise AppException(409, "The instructor is already unavailable in this interval.")
    record(
        db,
        user,
        "instructor.availability.created",
        reservation,
        body.model_dump(mode="json"),
    )
    db.commit()
    return {"success": True, "data": {"reservation_id": str(reservation.id)}}


@router.get("/instructors/{instructor_id}/schedule", summary="Retrieve an instructor schedule")
def get_instructor_schedule(
    instructor_id: UUID,
    start_date: date,
    end_date: date,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    instructor = db.get(Instructor, instructor_id)
    if instructor is None:
        raise AppException(404, "Instructor not found.")
    if user.role not in (UserRole.OWNER, UserRole.OFFICER) and (
        user.role != UserRole.INSTRUCTOR or instructor.user_id != user.id
    ):
        raise AppException(403, "You do not have permission to view this schedule.")
    if not 0 <= (end_date - start_date).days < 31:
        raise AppException(422, "Ask for 1 to 31 days.")
    rows = db.scalars(
        select(Reservation)
        .where(
            Reservation.is_active,
            Reservation.instructor_id == instructor.id,
            Reservation.start_at
            < datetime.combine(end_date, time.min, SCHOOL_TIMEZONE) + timedelta(days=1),
            Reservation.end_at
            > datetime.combine(start_date, time.min, SCHOOL_TIMEZONE),
        )
        .order_by(Reservation.start_at)
    ).all()
    return {
        "timezone": "Asia/Kolkata",
        "events": [
            {
                "id": str(row.id),
                "reservation_type": row.reservation_type,
                "start": row.start_at.isoformat(),
                "end": row.end_at.isoformat(),
            }
            for row in rows
        ],
    }


@router.get("/simulators", summary="List the simulators in service")
def list_simulators(db: Session = Depends(get_db)) -> list[SimulatorOut]:
    return db.scalars(
        select(Simulator).where(Simulator.is_active).order_by(Simulator.name)
    ).all()
