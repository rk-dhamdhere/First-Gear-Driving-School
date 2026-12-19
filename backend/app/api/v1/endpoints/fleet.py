"""What can be booked. Any signed-in user may ask, so no pay, phone or paper details."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import get_current_user
from app.models import Instructor, Simulator, User, Vehicle
from app.models.scheduling import VehicleStatus
from app.schemas.fleet import InstructorOut, SimulatorOut, VehicleOut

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


@router.get("/simulators", summary="List the simulators in service")
def list_simulators(db: Session = Depends(get_db)) -> list[SimulatorOut]:
    return db.scalars(
        select(Simulator).where(Simulator.is_active).order_by(Simulator.name)
    ).all()
