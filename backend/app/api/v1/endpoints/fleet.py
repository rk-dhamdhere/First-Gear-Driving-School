"""What can be booked, for any signed-in user: no pay, phone or paper details.

Everything under /fleet is for the office and, where they need it, instructors.
"""

from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import AwareDatetime
from sqlalchemy import or_, select
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import (
    STAFF,
    get_current_user,
    require_roles,
    require_staff,
)
from app.core.exceptions import AppException
from app.models import (
    FuelLog,
    Instructor,
    Reservation,
    Simulator,
    TrafficFine,
    User,
    Vehicle,
    VehicleMaintenanceLog,
)
from app.models.identity import UserRole
from app.models.onboarding import VehicleType
from app.models.scheduling import ShiftType, VehicleStatus
from app.schemas.fleet import (
    FleetVehicleOut,
    FuelRecordCreate,
    FineCreate,
    FineOut,
    FineUpdate,
    FuelRecordOut,
    InstructorOut,
    MaintenanceCreate,
    MaintenanceOut,
    OdometerUpdate,
    SimulatorOut,
    VehicleCreate,
    VehicleOut,
    VehicleStatusUpdate,
    VehicleUpdate,
)
from app.schemas.reservations import InstructorAvailabilityCreate, InstructorShiftUpdate
from app.services.events import record
from app.services.automation import SCHOOL_TIMEZONE
from app.models.scheduling import ReservationType
from app.services.fleet_management import (
    normalize_registration,
    status_transition,
    vehicle_availability,
    vehicle_history,
)

router = APIRouter(tags=["fleet"], dependencies=[Depends(get_current_user)])
FLEET_READERS = [Depends(require_roles(*STAFF, UserRole.INSTRUCTOR))]
OFFICE = [Depends(require_staff)]


def _flush_vehicle(db: Session) -> None:
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppException(
            409, "Another vehicle already has this name or registration number."
        ) from exc


@router.get("/vehicles", summary="List the vehicles in service")
def list_vehicles(db: Session = Depends(get_db)) -> list[VehicleOut]:
    return db.scalars(
        select(Vehicle)
        .where(Vehicle.status == VehicleStatus.ACTIVE)
        .order_by(Vehicle.name)
    ).all()


@router.get(
    "/fleet/vehicles",
    summary="Search and list fleet vehicles",
    dependencies=FLEET_READERS,
)
def search_vehicles(
    category: VehicleType | None = None,
    status: VehicleStatus | None = None,
    branch: str | None = None,
    search: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    sort: str = Query(default="name"),
    db: Session = Depends(get_db),
) -> list[FleetVehicleOut]:
    statement = select(Vehicle)
    if category is not None:
        statement = statement.where(Vehicle.vehicle_type == category)
    if status is not None:
        statement = statement.where(Vehicle.status == status)
    if search:
        needle = f"%{search.strip().lower()}%"
        statement = statement.where(
            or_(
                Vehicle.name.ilike(needle),
                Vehicle.registration_number.ilike(needle),
                Vehicle.model.ilike(needle),
            )
        )
    # Branch is not a database-owned vehicle field in the current schema.
    if branch:
        raise AppException(422, "Vehicle branch filtering is unavailable in the current schema.")
    sort_field = {
        "name": Vehicle.name,
        "registration_number": Vehicle.registration_number,
        "odometer_km": Vehicle.odometer_km,
        "created_at": Vehicle.created_at,
        "updated_at": Vehicle.updated_at,
    }.get(sort, Vehicle.name)
    statement = statement.order_by(sort_field).offset((page - 1) * page_size).limit(page_size)
    return db.scalars(statement).all()


@router.get(
    "/fleet/vehicles/availability",
    summary="Find available fleet vehicles",
    dependencies=FLEET_READERS,
)
def search_vehicle_availability(
    start_at: AwareDatetime,
    end_at: AwareDatetime,
    category: VehicleType | None = None,
    branch: str | None = None,
    db: Session = Depends(get_db),
) -> list[dict]:
    if start_at >= end_at:
        raise AppException(422, "Start time must be before end time.")
    if branch:
        raise AppException(422, "Vehicle branch filtering is unavailable in the current schema.")
    statement = select(Vehicle)
    if category is not None:
        statement = statement.where(Vehicle.vehicle_type == category)
    statement = statement.order_by(Vehicle.name)
    return [
        vehicle_availability(db, vehicle, start_at, end_at)
        for vehicle in db.scalars(statement).all()
    ]


@router.post("/fleet/vehicles", status_code=201, summary="Register a vehicle")
def register_vehicle(
    body: VehicleCreate,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
) -> FleetVehicleOut:
    registration_number = normalize_registration(body.registration_number)
    vehicle = Vehicle(
        name=body.name.strip(),
        registration_number=registration_number,
        vehicle_type=body.vehicle_type,
        model=body.model.strip(),
        is_dual_control=body.is_dual_control,
        status=VehicleStatus.ACTIVE,
        insurance_due_date=body.insurance_due_date,
        puc_due_date=body.puc_due_date,
        service_due_date=body.service_due_date,
        odometer_km=body.odometer_km,
    )
    db.add(vehicle)
    _flush_vehicle(db)
    record(db, user, "vehicle.registered", vehicle, body.model_dump(mode="json"))
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.get(
    "/fleet/vehicles/{vehicle_id}",
    summary="Retrieve vehicle details",
    dependencies=FLEET_READERS,
)
def get_vehicle(
    vehicle_id: UUID,
    db: Session = Depends(get_db),
) -> FleetVehicleOut:
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise AppException(404, "Vehicle not found.")
    return vehicle


@router.patch("/fleet/vehicles/{vehicle_id}", summary="Update vehicle information")
def update_vehicle(
    vehicle_id: UUID,
    body: VehicleUpdate,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
) -> FleetVehicleOut:
    vehicle = db.get(Vehicle, vehicle_id, with_for_update=True)
    if vehicle is None:
        raise AppException(404, "Vehicle not found.")
    before = VehicleUpdate.model_validate(vehicle).model_dump(
        mode="json", include=body.model_fields_set
    )
    for field in body.model_fields_set:
        value = getattr(body, field)
        if field == "registration_number" and value is not None:
            value = normalize_registration(value)
        if field in ("name", "model") and value is not None:
            value = value.strip()
        setattr(vehicle, field, value)
    _flush_vehicle(db)
    record(db, user, "vehicle.updated", vehicle, {"from": before, "to": body.model_dump(mode="json", exclude_unset=True)})
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.post("/fleet/vehicles/{vehicle_id}/status", summary="Change vehicle operational status")
def change_vehicle_status(
    vehicle_id: UUID,
    body: VehicleStatusUpdate,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
) -> FleetVehicleOut:
    vehicle = db.get(Vehicle, vehicle_id, with_for_update=True)
    if vehicle is None:
        raise AppException(404, "Vehicle not found.")
    if not status_transition(vehicle.status, body.status):
        raise AppException(409, f"Cannot change vehicle status from {vehicle.status.value} to {body.status.value}.")
    if body.status == VehicleStatus.MAINTENANCE:
        active = db.scalar(
            select(Reservation.id).where(
                Reservation.vehicle_id == vehicle.id,
                Reservation.is_active,
                Reservation.start_at <= datetime.now(UTC),
                Reservation.end_at >= datetime.now(UTC),
            ).limit(1)
        )
        if active:
            raise AppException(409, "The vehicle has an active reservation.")
    before = vehicle.status
    vehicle.status = body.status
    db.flush()
    record(db, user, "vehicle.status_changed", vehicle, {"from": before.value, "to": body.status.value, "reason": body.reason})
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.get("/fleet/vehicles/{vehicle_id}/history", summary="Retrieve vehicle audit history")
def get_vehicle_history(
    vehicle_id: UUID,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
) -> list[dict]:
    if db.get(Vehicle, vehicle_id) is None:
        raise AppException(404, "Vehicle not found.")
    return vehicle_history(db, vehicle_id)


@router.get(
    "/fleet/vehicles/{vehicle_id}/availability",
    summary="Check one vehicle availability",
    dependencies=FLEET_READERS,
)
def get_vehicle_availability(
    vehicle_id: UUID,
    start_at: AwareDatetime,
    end_at: AwareDatetime,
    db: Session = Depends(get_db),
) -> dict:
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise AppException(404, "Vehicle not found.")
    return vehicle_availability(db, vehicle, start_at, end_at)


@router.post("/fleet/vehicles/{vehicle_id}/odometer", summary="Update the vehicle odometer")
def update_odometer(
    vehicle_id: UUID,
    body: OdometerUpdate,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER, UserRole.INSTRUCTOR)),
    db: Session = Depends(get_db),
) -> dict:
    vehicle = db.get(Vehicle, vehicle_id, with_for_update=True)
    if vehicle is None:
        raise AppException(404, "Vehicle not found.")
    if body.odometer_km < vehicle.odometer_km:
        raise AppException(422, "Odometer readings cannot decrease.")
    old = vehicle.odometer_km
    vehicle.odometer_km = body.odometer_km
    db.flush()
    record(db, user, "vehicle.odometer_updated", vehicle, {"from": old, "to": body.odometer_km})
    db.commit()
    db.refresh(vehicle)
    return {"vehicle_id": vehicle.id, "odometer_km": vehicle.odometer_km}


@router.get(
    "/fleet/vehicles/{vehicle_id}/odometer",
    summary="Retrieve latest odometer reading",
    dependencies=FLEET_READERS,
)
def get_odometer(vehicle_id: UUID, db: Session = Depends(get_db)) -> dict:
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise AppException(404, "Vehicle not found.")
    return {"vehicle_id": vehicle.id, "odometer_km": vehicle.odometer_km}


@router.post("/fleet/maintenance", status_code=201, summary="Record or schedule vehicle maintenance")
def create_maintenance(
    body: MaintenanceCreate,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER)),
    db: Session = Depends(get_db),
) -> MaintenanceOut:
    vehicle = db.get(Vehicle, body.vehicle_id, with_for_update=True)
    if vehicle is None:
        raise AppException(404, "Vehicle not found.")
    if body.odometer_km < vehicle.odometer_km:
        raise AppException(422, "Maintenance odometer reading cannot be below the current reading.")
    reservation = None
    if body.reservation_id is not None:
        reservation = db.get(Reservation, body.reservation_id)
        if reservation is None or reservation.reservation_type != ReservationType.MAINTENANCE:
            raise AppException(404, "Maintenance reservation not found.")
        if reservation.vehicle_id != vehicle.id:
            raise AppException(409, "The maintenance reservation is for another vehicle.")

    log = VehicleMaintenanceLog(
        vehicle_id=vehicle.id,
        reservation_id=reservation.id if reservation else None,
        service_date=body.service_date,
        description=body.description.strip(),
        odometer_km=body.odometer_km,
        cost=body.cost,
    )
    db.add(log)
    vehicle.odometer_km = max(vehicle.odometer_km, body.odometer_km)
    db.flush()
    record(db, user, "vehicle.maintenance.recorded", log, body.model_dump(mode="json"))
    db.commit()
    db.refresh(log)
    return log


@router.get(
    "/fleet/maintenance",
    summary="List fleet maintenance records",
    dependencies=OFFICE,
)
def list_maintenance(
    vehicle_id: UUID | None = None,
    db: Session = Depends(get_db),
) -> list[MaintenanceOut]:
    statement = select(VehicleMaintenanceLog).order_by(VehicleMaintenanceLog.service_date.desc())
    if vehicle_id is not None:
        statement = statement.where(VehicleMaintenanceLog.vehicle_id == vehicle_id)
    return db.scalars(statement).all()


@router.get(
    "/fleet/maintenance/{maintenance_id}",
    summary="Retrieve maintenance details",
    dependencies=OFFICE,
)
def get_maintenance(maintenance_id: UUID, db: Session = Depends(get_db)) -> MaintenanceOut:
    log = db.get(VehicleMaintenanceLog, maintenance_id)
    if log is None:
        raise AppException(404, "Maintenance record not found.")
    return log


@router.get(
    "/fleet/vehicles/{vehicle_id}/maintenance",
    summary="Retrieve vehicle maintenance history",
    dependencies=OFFICE,
)
def vehicle_maintenance(vehicle_id: UUID, db: Session = Depends(get_db)) -> list[MaintenanceOut]:
    if db.get(Vehicle, vehicle_id) is None:
        raise AppException(404, "Vehicle not found.")
    return db.scalars(
        select(VehicleMaintenanceLog)
        .where(VehicleMaintenanceLog.vehicle_id == vehicle_id)
        .order_by(VehicleMaintenanceLog.service_date.desc())
    ).all()


@router.post("/fleet/fuel-records", status_code=201, summary="Record a fuel fill")
def create_fuel(
    body: FuelRecordCreate,
    user: User = Depends(require_roles(UserRole.OWNER, UserRole.OFFICER, UserRole.INSTRUCTOR)),
    db: Session = Depends(get_db),
) -> FuelRecordOut:
    vehicle = db.get(Vehicle, body.vehicle_id, with_for_update=True)
    if vehicle is None:
        raise AppException(404, "Vehicle not found.")
    if body.odometer_km < vehicle.odometer_km:
        raise AppException(422, "Fuel odometer reading cannot be below the current reading.")
    record_row = FuelLog(
        vehicle_id=vehicle.id,
        filled_at=body.filled_at,
        litres=body.litres,
        cost=body.cost,
        odometer_km=body.odometer_km,
    )
    db.add(record_row)
    vehicle.odometer_km = body.odometer_km
    db.flush()
    record(db, user, "vehicle.fuel_recorded", record_row, body.model_dump(mode="json"))
    db.commit()
    db.refresh(record_row)
    return record_row


@router.get(
    "/fleet/fuel-records",
    summary="List fuel records",
    dependencies=OFFICE,
)
def list_fuel(
    vehicle_id: UUID | None = None,
    db: Session = Depends(get_db),
) -> list[FuelRecordOut]:
    statement = select(FuelLog).order_by(FuelLog.filled_at.desc())
    if vehicle_id is not None:
        statement = statement.where(FuelLog.vehicle_id == vehicle_id)
    return db.scalars(statement).all()


@router.get(
    "/fleet/fuel-records/{record_id}",
    summary="Retrieve a fuel record",
    dependencies=OFFICE,
)
def get_fuel(record_id: UUID, db: Session = Depends(get_db)) -> FuelRecordOut:
    row = db.get(FuelLog, record_id)
    if row is None:
        raise AppException(404, "Fuel record not found.")
    return row


@router.get(
    "/fleet/vehicles/{vehicle_id}/fuel-history",
    summary="Retrieve vehicle fuel history",
    dependencies=OFFICE,
)
def vehicle_fuel(vehicle_id: UUID, db: Session = Depends(get_db)) -> list[FuelRecordOut]:
    if db.get(Vehicle, vehicle_id) is None:
        raise AppException(404, "Vehicle not found.")
    return db.scalars(
        select(FuelLog)
        .where(FuelLog.vehicle_id == vehicle_id)
        .order_by(FuelLog.filled_at.desc())
    ).all()


@router.post(
    "/fleet/fines",
    status_code=201,
    summary="Record a traffic fine and trace who had the vehicle",
)
def create_fine(
    body: FineCreate,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> FineOut:
    if db.get(Vehicle, body.vehicle_id) is None:
        raise AppException(404, "Vehicle not found.")
    if body.violation_at > datetime.now(UTC):
        raise AppException(422, "The violation is in the future.")
    # With the buffer: the instructor still drives between two lessons.
    reservation = db.scalar(
        select(Reservation).where(
            Reservation.is_active,
            Reservation.vehicle_id == body.vehicle_id,
            Reservation.instructor_id.is_not(None),
            Reservation.occupied_range.contains(body.violation_at),
        )
    )
    fine = TrafficFine(
        **body.model_dump(),
        reservation_id=reservation.id if reservation else None,
        instructor_id=reservation.instructor_id if reservation else None,
    )
    db.add(fine)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppException(409, "This challan is already recorded.") from exc
    record(db, user, "traffic_fine.recorded", fine, body.model_dump(mode="json"))
    db.commit()
    return fine


@router.get("/fleet/fines", summary="List traffic fines", dependencies=OFFICE)
def list_fines(
    vehicle_id: UUID | None = None,
    instructor_id: UUID | None = None,
    unpaid_only: bool = False,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[FineOut]:
    fines = select(TrafficFine).order_by(TrafficFine.violation_at.desc())
    if vehicle_id is not None:
        fines = fines.where(TrafficFine.vehicle_id == vehicle_id)
    if instructor_id is not None:
        fines = fines.where(TrafficFine.instructor_id == instructor_id)
    if unpaid_only:
        fines = fines.where(TrafficFine.paid_at.is_(None))
    return db.scalars(fines.limit(limit).offset(offset)).all()


@router.patch("/fleet/fines/{fine_id}", summary="Assign a fine or mark it paid")
def update_fine(
    fine_id: UUID,
    body: FineUpdate,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> FineOut:
    fine = db.get(TrafficFine, fine_id, with_for_update=True)
    if fine is None:
        raise AppException(404, "Fine not found.")
    if body.instructor_id and db.get(Instructor, body.instructor_id) is None:
        raise AppException(404, "Instructor not found.")
    for field in body.model_fields_set:
        setattr(fine, field, getattr(body, field))
    record(
        db,
        user,
        "traffic_fine.updated",
        fine,
        body.model_dump(mode="json", exclude_unset=True),
    )
    db.commit()
    return fine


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
