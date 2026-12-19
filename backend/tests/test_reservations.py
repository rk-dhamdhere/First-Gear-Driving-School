from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, time, timedelta
from time import monotonic, sleep
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models import (
    AuditEvent,
    Enrollment,
    Instructor,
    Learner,
    Lesson,
    OutboxEvent,
    Package,
    Reservation,
    RtoCase,
    Simulator,
    User,
    Vehicle,
)
from app.models.identity import UserRole
from app.models.onboarding import LearnerStatus, VehicleType
from app.models.scheduling import Gender, ReservationType, ShiftType, VehicleStatus
from app.models.training import LessonType, RtoStatus, SessionStatus
from app.services.automation import SCHOOL_TIMEZONE
from app.services.learners import new_enrollment
from tests.conftest import add_learner, add_user, auth

API = "/api/v1"
SUNDAY = 7


def next_wednesday(hour: int = 10, minute: int = 0) -> datetime:
    day = datetime.now(SCHOOL_TIMEZONE).date() + timedelta(days=7)
    day += timedelta(days=(3 - day.isoweekday()) % 7)
    return datetime.combine(day, time(hour, minute), SCHOOL_TIMEZONE)


def add_vehicle(db: Session, kind: VehicleType = VehicleType.CAR) -> Vehicle:
    vehicle = Vehicle(
        name=f"T-{uuid4().hex[:12]}",
        registration_number=uuid4().hex[:16],
        vehicle_type=kind,
        model="Test",
        is_dual_control=True,
    )
    db.add(vehicle)
    db.commit()
    return vehicle


def add_instructor(db: Session, off_days: tuple[int, ...] = (SUNDAY,)) -> Instructor:
    instructor = Instructor(
        user_id=add_user(db, UserRole.INSTRUCTOR).id,
        gender=Gender.MALE,
        hourly_rate=250,
        shift_type=ShiftType.SPLIT,
        weekly_off_days=list(off_days),
    )
    db.add(instructor)
    db.commit()
    return instructor


def enroll(db: Session, learner: Learner, code: str = "CAR_LEARNER") -> Enrollment:
    package = db.scalars(select(Package).where(Package.code == code)).one()
    enrollment = new_enrollment(learner.id, package)
    learner.status = LearnerStatus.ENROLLED
    db.add(enrollment)
    db.commit()
    return enrollment


class Desk:
    """One enrolled learner with a car and an instructor, and the calls to book them."""

    def __init__(self, api: TestClient, db: Session, headers: dict[str, str]) -> None:
        self.api, self.db, self.headers = api, db, headers
        self.user = add_user(db, UserRole.LEARNER)
        self.learner = add_learner(db, self.user)
        self.enrollment = enroll(db, self.learner)
        self.car = add_vehicle(db)
        self.instructor = add_instructor(db)

    def book(
        self,
        start: datetime,
        headers: dict[str, str] | None = None,
        learner: Learner | None = None,
        **body: Any,
    ) -> Response:
        payload = {
            "vehicle_id": str(self.car.id),
            "instructor_id": str(self.instructor.id),
            "enrollment_id": str(self.enrollment.id),
            "start_at": start.isoformat(),
        } | body
        return self.api.post(
            f"{API}/learners/{(learner or self.learner).id}/lessons",
            json=payload,
            headers=headers or self.headers,
        )

    def act(self, reservation_id: str, action: str, headers=None, **body) -> Response:
        return self.api.post(
            f"{API}/reservations/{reservation_id}/{action}",
            json=body,
            headers=headers or self.headers,
        )

    def direct(self, start: datetime, kind: LessonType = LessonType.COURSE) -> str:
        """A lesson at a time of day the API would refuse, for the 3-hour rule."""
        start = start.astimezone(UTC)
        reservation = Reservation(
            reservation_type=ReservationType.LESSON,
            vehicle_id=self.car.id,
            instructor_id=self.instructor.id,
            start_at=start,
            end_at=start + timedelta(minutes=45),
        )
        self.db.add(reservation)
        self.db.flush()
        self.db.add(
            Lesson(
                reservation_id=reservation.id,
                learner_id=self.learner.id,
                enrollment_id=self.enrollment.id,
                lesson_type=kind,
            )
        )
        self.db.commit()
        return str(reservation.id)


@pytest.fixture
def desk(api: TestClient, db: Session, officer: dict[str, str]) -> Desk:
    return Desk(api, db, officer)


def test_booking_is_recorded_with_its_buffer(desk: Desk, db: Session) -> None:
    response = desk.book(next_wednesday(), travel_buffer_min=20)

    assert response.status_code == 201
    booked = response.json()
    assert booked["lesson"]["lesson_type"] == "COURSE"
    assert booked["travel_buffer_min"] == 20
    length = datetime.fromisoformat(booked["end_at"]) - next_wednesday()
    assert length == timedelta(minutes=45)
    for wanted in (
        select(AuditEvent).where(AuditEvent.entity_id == booked["id"]),
        select(OutboxEvent).where(
            OutboxEvent.payload["lesson_id"].astext == booked["lesson"]["id"]
        ),
    ):
        assert len(db.scalars(wanted).all()) == 1


@pytest.mark.parametrize(("buffer", "status"), [(14, 422), (15, 201), (30, 201), (31, 422)])
def test_buffer_is_15_to_30_minutes(desk: Desk, buffer: int, status: int) -> None:
    response = desk.book(next_wednesday(), travel_buffer_min=buffer)

    assert response.status_code == status


def test_buffer_blocks_the_next_lesson_in_the_same_car(desk: Desk, db: Session) -> None:
    other = add_learner(db)
    body = {"learner": other, "enrollment_id": str(enroll(db, other).id)}
    desk.book(next_wednesday(10))

    assert desk.book(next_wednesday(10, 59), **body).status_code == 409
    assert desk.book(next_wednesday(11), **body).status_code == 201


def test_simultaneous_bookings_of_one_slot_have_one_winner(
    desk: Desk, db: Session
) -> None:
    learners = [add_learner(db) for _ in range(6)]
    enrollments = [enroll(db, learner) for learner in learners]

    def book(pair: tuple[Learner, Enrollment]) -> Response:
        return desk.book(
            next_wednesday(), learner=pair[0], enrollment_id=str(pair[1].id)
        )

    with ThreadPoolExecutor(6) as pool:
        answers = list(pool.map(book, zip(learners, enrollments, strict=True)))

    assert sorted(a.status_code for a in answers) == [201] + [409] * 5
    active = select(Reservation).where(
        Reservation.vehicle_id == desk.car.id, Reservation.is_active
    )
    assert len(db.scalars(active).all()) == 1
    loser = next(a for a in answers if a.status_code == 409).json()
    assert loser["success"] is False
    assert len(loser["alternatives"]) == 3


def test_every_alternative_can_really_be_booked(desk: Desk, db: Session) -> None:
    desk.book(next_wednesday())
    other = add_learner(db)
    body = {"learner": other, "enrollment_id": str(enroll(db, other).id)}

    refused = desk.book(next_wednesday(), **body)

    assert refused.status_code == 409
    for slot in refused.json()["alternatives"]:
        booked = desk.book(
            datetime.fromisoformat(slot["start_at"]),
            vehicle_id=slot["vehicle_id"],
            instructor_id=slot["instructor_id"],
            **body,
        )
        assert booked.status_code == 201
        cancelled = desk.act(booked.json()["id"], "cancel", reason="test")
        assert cancelled.status_code == 200


def test_deadlock_is_answered_with_409(desk: Desk) -> None:
    start = next_wednesday()
    with SessionLocal() as rival, ThreadPoolExecutor(1) as pool:
        rival.add(
            Reservation(
                reservation_type=ReservationType.INSTRUCTOR_OFF,
                instructor_id=desk.instructor.id,
                start_at=start,
                end_at=start + timedelta(hours=1),
            )
        )
        rival.flush()
        answer = pool.submit(desk.book, start)
        # Once the API waits for our row, want the learner row it holds: a real deadlock.
        # It waited first, so PostgreSQL ends the API's transaction, not ours.
        waiting = text(
            "SELECT count(*) FROM pg_stat_activity"
            " WHERE datname = current_database() AND wait_event_type = 'Lock'"
        )
        deadline = monotonic() + 10
        while not rival.scalar(waiting):
            assert monotonic() < deadline, "the API never waited"
            # Statistics are frozen within a transaction unless cleared.
            rival.execute(text("SELECT pg_stat_clear_snapshot()"))
            sleep(0.02)
        rival.scalar(
            select(Learner.id).where(Learner.id == desk.learner.id).with_for_update()
        )
        rival.commit()
        response = answer.result()

    assert response.status_code == 409
    assert response.json()["alternatives"]


def test_learner_cannot_be_in_two_places(desk: Desk, db: Session) -> None:
    elsewhere = {
        "vehicle_id": str(add_vehicle(db).id),
        "instructor_id": str(add_instructor(db).id),
    }
    desk.book(next_wednesday(10))

    clash = desk.book(next_wednesday(10, 30), **elsewhere)

    assert clash.status_code == 409
    taken_until = next_wednesday(10, 45)
    for slot in clash.json()["alternatives"]:
        start = datetime.fromisoformat(slot["start_at"])
        end = datetime.fromisoformat(slot["end_at"])
        assert start >= taken_until or end <= next_wednesday(10)
    # The buffer belongs to the car and instructor, not to the learner.
    assert desk.book(taken_until, **elsewhere).status_code == 201


def test_simultaneous_bookings_for_one_learner_have_one_winner(
    desk: Desk, db: Session
) -> None:
    pairs = [(add_vehicle(db), add_instructor(db)) for _ in range(5)]

    def book(pair: tuple[Vehicle, Instructor]) -> int:
        return desk.book(
            next_wednesday(), vehicle_id=str(pair[0].id), instructor_id=str(pair[1].id)
        ).status_code

    with ThreadPoolExecutor(5) as pool:
        assert sorted(pool.map(book, pairs)) == [201] + [409] * 4


def test_weekly_day_off_is_respected_in_school_time(desk: Desk, db: Session) -> None:
    wednesday_off = add_instructor(db, off_days=(3,))
    body = {"instructor_id": str(wednesday_off.id)}

    # 6 AM on Thursday in India is still Wednesday in UTC.
    thursday = next_wednesday(6) + timedelta(days=1)
    refused = desk.book(next_wednesday(), **body)

    assert refused.status_code == 409
    for slot in refused.json()["alternatives"]:
        start = datetime.fromisoformat(slot["start_at"]).astimezone(SCHOOL_TIMEZONE)
        if slot["instructor_id"] == body["instructor_id"]:
            assert start.isoweekday() != 3
    assert desk.book(thursday.astimezone(UTC), **body).status_code == 201


@pytest.mark.parametrize(
    ("start", "status"),
    [((5, 59), 422), ((6, 0), 201), ((19, 15), 201), ((19, 16), 422)],
)
def test_opening_hours(desk: Desk, start: tuple[int, int], status: int) -> None:
    assert desk.book(next_wednesday(*start)).status_code == status


def test_vehicle_must_be_in_service_and_fit_the_package(
    desk: Desk, db: Session
) -> None:
    scooter = add_vehicle(db, VehicleType.SCOOTER)
    wrong = desk.book(next_wednesday(), vehicle_id=str(scooter.id))
    desk.car.status = VehicleStatus.MAINTENANCE
    db.commit()

    assert wrong.status_code == 409
    assert desk.book(next_wednesday()).status_code == 409


def test_lesson_quota_and_extra_lessons(desk: Desk, db: Session) -> None:
    desk.enrollment.lesson_quota = 1
    db.commit()
    first = desk.book(next_wednesday(8))
    assert desk.book(next_wednesday(12)).status_code == 409

    extra = desk.book(next_wednesday(12), extra=True)
    assert extra.json()["lesson"]["lesson_type"] == "EXTRA"
    by_learner = desk.book(next_wednesday(14), auth(desk.user), extra=True)
    assert by_learner.status_code == 403

    # Cancelled in good time, so the lesson comes back.
    desk.act(first.json()["id"], "cancel", reason="Exam")
    assert desk.book(next_wednesday(16)).status_code == 201


def test_one_trial_lesson_moves_an_enquiry_along(desk: Desk, db: Session) -> None:
    learner = add_learner(db)
    body = {"learner": learner, "enrollment_id": None}

    trial = desk.book(next_wednesday(), **body)

    assert trial.json()["lesson"]["lesson_type"] == "TRIAL"
    db.refresh(learner)
    assert learner.status == LearnerStatus.TRIAL
    assert desk.book(next_wednesday(15), **body).status_code == 409


@pytest.mark.parametrize(
    ("hours", "by", "allowed", "deducted"),
    [
        (2.9, "learner", True, True),
        (3.1, "learner", True, False),
        # Staff cancel for free, unless they say otherwise.
        (2.9, "staff", True, False),
        (2.9, "staff, deducting", True, True),
        (3.1, "staff, deducting", True, False),
        # The package does not allow it.
        (2.9, "learner", False, False),
    ],
)
def test_late_cancellation_costs_a_lesson(
    desk: Desk,
    db: Session,
    hours: float,
    by: str,
    allowed: bool,
    deducted: bool,
) -> None:
    desk.enrollment.allow_late_cancel_deduction = allowed
    desk.enrollment.lesson_quota = 1
    db.commit()
    lesson = desk.direct(datetime.now(UTC) + timedelta(hours=hours))

    response = desk.act(
        lesson,
        "cancel",
        auth(desk.user) if by == "learner" else None,
        reason="Ill",
        deduct_lesson=by == "staff, deducting",
    )

    assert response.status_code == 200
    body = response.json()
    assert (body["is_active"], body["lesson"]["status"]) == (False, "CANCELLED")
    assert body["lesson"]["quota_deducted"] is deducted
    assert desk.act(lesson, "cancel", reason="Again").status_code == 409
    # A deducted lesson stays used; the slot itself is free again either way.
    rebooked = desk.book(next_wednesday())
    assert rebooked.status_code == (409 if deducted else 201)


def test_late_cancellation_of_an_extra_lesson_costs_nothing(desk: Desk) -> None:
    lesson = desk.direct(datetime.now(UTC) + timedelta(hours=1), LessonType.EXTRA)

    response = desk.act(lesson, "cancel", auth(desk.user), reason="Ill")

    assert response.json()["lesson"]["quota_deducted"] is False


def test_started_lesson_cannot_be_cancelled_or_moved(desk: Desk) -> None:
    lesson = desk.direct(datetime.now(UTC) - timedelta(minutes=5))

    assert desk.act(lesson, "cancel", reason="Late").status_code == 409
    moved = desk.act(lesson, "reschedule", start_at=next_wednesday().isoformat())
    assert moved.status_code == 409


def test_learner_books_and_moves_only_with_three_hours_notice(
    desk: Desk, db: Session
) -> None:
    own = auth(desk.user)
    late = desk.direct(datetime.now(UTC) + timedelta(hours=2))
    start = {"start_at": next_wednesday().isoformat()}

    assert desk.act(late, "reschedule", own, **start).status_code == 409
    assert desk.act(late, "reschedule", **start).status_code == 200

    early = desk.book(next_wednesday(14), own).json()
    moved = desk.act(
        early["id"], "reschedule", own, start_at=next_wednesday(16).isoformat()
    )
    assert moved.status_code == 200


def test_reschedule_keeps_length_and_respects_conflicts(
    desk: Desk, db: Session
) -> None:
    other = add_learner(db)
    desk.book(next_wednesday(14), learner=other, enrollment_id=str(enroll(db, other).id))
    lesson = desk.book(next_wednesday(10)).json()

    # Moving by 15 minutes overlaps only its own old slot.
    nudged = desk.act(
        lesson["id"], "reschedule", start_at=next_wednesday(10, 15).isoformat()
    ).json()
    assert datetime.fromisoformat(nudged["end_at"]) == next_wednesday(11)

    clash = desk.act(
        lesson["id"], "reschedule", start_at=next_wednesday(14, 15).isoformat()
    )
    assert clash.status_code == 409
    assert len(clash.json()["alternatives"]) == 3

    # A breakdown: same time, another car.
    spare = add_vehicle(db)
    swapped = desk.act(lesson["id"], "reschedule", vehicle_id=str(spare.id)).json()
    assert swapped["vehicle_id"] == str(spare.id)
    assert datetime.fromisoformat(swapped["start_at"]) == next_wednesday(10, 15)


@pytest.fixture
def rto(desk: Desk, db: Session) -> RtoCase:
    """Eligible since today, until 30 days after next Wednesday."""
    eligible = datetime.now(SCHOOL_TIMEZONE).date()
    case = RtoCase(
        enrollment_id=desk.enrollment.id,
        status=RtoStatus.WAITING,
        ll_issue_date=eligible - timedelta(days=30),
        ll_eligibility_date=eligible,
        ll_expiry_date=next_wednesday().date() + timedelta(days=30),
        assigned_practice_vehicle_id=desk.car.id,
    )
    db.add(case)
    db.commit()
    return case


def book_test(desk: Desk, start: datetime, **body: Any) -> Response:
    payload = {
        "enrollment_id": str(desk.enrollment.id),
        "instructor_id": str(desk.instructor.id),
        "start_at": start.isoformat(),
        "duration_min": 120,
    } | body
    return desk.api.post(
        f"{API}/learners/{desk.learner.id}/rto-duty", json=payload, headers=desk.headers
    )


def test_rto_duty_always_takes_the_practice_car(
    desk: Desk, db: Session, rto: RtoCase
) -> None:
    other_car = add_vehicle(db)

    booked = book_test(desk, next_wednesday(), vehicle_id=str(other_car.id))

    assert booked.status_code == 201
    assert booked.json()["vehicle_id"] == str(desk.car.id)
    db.refresh(rto)
    assert rto.status == RtoStatus.TEST_BOOKED
    assert str(rto.rto_duty_reservation_id) == booked.json()["id"]
    reservation_id = booked.json()["id"]
    swap = desk.act(reservation_id, "reschedule", vehicle_id=str(other_car.id))
    assert swap.status_code == 422
    # The learner is at the RTO, so no lesson fits then, even in another car.
    lesson = desk.book(
        next_wednesday(11),
        vehicle_id=str(other_car.id),
        instructor_id=str(add_instructor(db).id),
    )
    assert lesson.status_code == 409

    assert desk.act(reservation_id, "cancel", reason="RTO closed").status_code == 200
    db.refresh(rto)
    assert (rto.status, rto.rto_duty_reservation_id) == (RtoStatus.ELIGIBLE, None)


def test_rto_alternatives_keep_the_practice_car(
    desk: Desk, db: Session, rto: RtoCase
) -> None:
    other = add_learner(db)
    desk.book(next_wednesday(10), learner=other, enrollment_id=str(enroll(db, other).id))

    clash = book_test(desk, next_wednesday(10))

    assert clash.status_code == 409
    slots = clash.json()["alternatives"]
    assert {slot["vehicle_id"] for slot in slots} == {str(desk.car.id)}


def test_rto_test_is_bookable_only_once_the_learner_is_eligible(
    desk: Desk, db: Session, rto: RtoCase
) -> None:
    rto.ll_issue_date += timedelta(days=1)
    rto.ll_eligibility_date += timedelta(days=1)
    db.commit()

    # The test itself would be after the eligibility date.
    assert book_test(desk, next_wednesday()).status_code == 409


@pytest.mark.parametrize(("day", "status"), [(30, 201), (31, 409)])
def test_rto_test_must_come_before_the_licence_expires(
    desk: Desk, db: Session, rto: RtoCase, day: int, status: int
) -> None:
    desk.instructor.weekly_off_days = []
    db.commit()

    assert book_test(desk, next_wednesday() + timedelta(days=day)).status_code == status


def test_maintenance_and_leave_block_lessons_until_cancelled(desk: Desk) -> None:
    for kind, resource in (
        ("MAINTENANCE", {"vehicle_id": str(desk.car.id)}),
        ("INSTRUCTOR_OFF", {"instructor_id": str(desk.instructor.id)}),
    ):
        body = {
            "reservation_type": kind,
            "start_at": next_wednesday(6).isoformat(),
            "end_at": (next_wednesday(6) + timedelta(days=2)).isoformat(),
        }
        url = f"{API}/reservations"
        block = desk.api.post(url, json=body | resource, headers=desk.headers)
        assert block.status_code == 201
        assert desk.api.post(url, json=body, headers=desk.headers).status_code == 422
        again = desk.api.post(url, json=body | resource, headers=desk.headers)
        assert again.status_code == 409
        assert desk.book(next_wednesday()).status_code == 409
        desk.act(block.json()["id"], "cancel", reason="Done")

    assert desk.book(next_wednesday()).status_code == 201


def test_people_see_and_touch_only_their_own_bookings(desk: Desk, db: Session) -> None:
    booked = desk.book(next_wednesday()).json()
    day: date = next_wednesday().date()
    query = {"from_date": str(day), "to_date": str(day)}

    def sees(headers: dict[str, str]) -> bool:
        rows = desk.api.get(f"{API}/reservations", params=query, headers=headers).json()
        return booked["id"] in [row["id"] for row in rows]

    teacher = auth(db.get_one(User, desk.instructor.user_id))
    other_teacher = auth(db.get_one(User, add_instructor(db).user_id))
    stranger = auth(add_user(db, UserRole.LEARNER))
    assert sees(desk.headers) and sees(auth(desk.user)) and sees(teacher)
    assert not sees(other_teacher) and not sees(stranger)

    for headers in (teacher, stranger):
        assert desk.act(booked["id"], "cancel", headers, reason="x").status_code == 403
        assert desk.act(booked["id"], "reschedule", headers).status_code == 403
        assert desk.book(next_wednesday(16), headers).status_code == 403


def add_simulator(db: Session) -> Simulator:
    simulator = Simulator(name=f"S-{uuid4().hex[:12]}")
    db.add(simulator)
    db.commit()
    return simulator


def book_simulator(
    desk: Desk, simulator: Simulator, start: datetime, headers=None
) -> Response:
    return desk.api.post(
        f"{API}/learners/{desk.learner.id}/simulator-sessions",
        json={
            "enrollment_id": str(desk.enrollment.id),
            "simulator_id": str(simulator.id),
            "start_at": start.isoformat(),
        },
        headers=headers or desk.headers,
    )


def test_learner_books_moves_and_cancels_a_simulator_session(
    desk: Desk, db: Session
) -> None:
    desk.enrollment.simulator_quota = 1
    db.commit()
    simulator, own = add_simulator(db), auth(desk.user)

    booked = book_simulator(desk, simulator, next_wednesday(10), own)

    assert booked.status_code == 201
    session = booked.json()
    assert session["simulator_id"] == str(simulator.id)
    assert datetime.fromisoformat(session["end_at"]) == next_wednesday(10, 30)
    # One quota for the simulator, another for lessons; the learner is busy for both.
    assert book_simulator(desk, simulator, next_wednesday(12), own).status_code == 409
    assert desk.book(next_wednesday(10, 15)).status_code == 409
    day = str(next_wednesday().date())
    timetable = desk.api.get(
        f"{API}/reservations", params={"from_date": day, "to_date": day}, headers=own
    )
    assert session["id"] in [row["id"] for row in timetable.json()]
    stranger = auth(add_user(db, UserRole.LEARNER))
    denied = desk.act(session["id"], "cancel", stranger, reason="x")
    assert denied.status_code == 403

    spare = add_simulator(db)
    moved = desk.act(
        session["id"],
        "reschedule",
        own,
        start_at=next_wednesday(14).isoformat(),
        simulator_id=str(spare.id),
    )
    assert moved.json()["simulator_id"] == str(spare.id)
    car = desk.act(session["id"], "reschedule", vehicle_id=str(desk.car.id))
    assert car.status_code == 422

    # Cancelled, so the session comes back.
    cancelled = desk.act(session["id"], "cancel", own, reason="Ill")
    assert cancelled.status_code == 200
    assert book_simulator(desk, simulator, next_wednesday(12), own).status_code == 201


def test_taken_simulator_gives_bookable_alternatives(desk: Desk, db: Session) -> None:
    desk.enrollment.simulator_quota = 5
    other = Desk(desk.api, db, desk.headers)
    other.enrollment.simulator_quota = 5
    db.commit()
    simulator = add_simulator(db)
    book_simulator(other, simulator, next_wednesday())

    refused = book_simulator(desk, simulator, next_wednesday())

    assert refused.status_code == 409
    slots = refused.json()["alternatives"]
    assert len(slots) == 3
    slot = slots[0]
    booked = book_simulator(
        desk,
        db.get_one(Simulator, slot["simulator_id"]),
        datetime.fromisoformat(slot["start_at"]),
    )
    assert booked.status_code == 201


def free_slots(desk: Desk, headers=None, **query: Any) -> Response:
    return desk.api.get(
        f"{API}/learners/{desk.learner.id}/free-slots",
        params={"day": str(next_wednesday().date())} | query,
        headers=headers or desk.headers,
    )


def test_free_slots_leave_out_what_is_taken(desk: Desk, db: Session) -> None:
    chosen = {
        "enrollment_id": str(desk.enrollment.id),
        "vehicle_id": str(desk.car.id),
        "instructor_id": str(desk.instructor.id),
    }
    other = add_learner(db)
    desk.book(next_wednesday(10), learner=other, enrollment_id=str(enroll(db, other).id))

    slots = free_slots(desk, auth(desk.user), **chosen).json()

    starts = [datetime.fromisoformat(slot["start_at"]) for slot in slots]
    assert starts[0] == next_wednesday(6)
    assert starts[-1] == next_wednesday(19, 15)
    # 45 minutes plus the 15-minute buffer, on both sides of the 10:00 lesson.
    taken = [s for s in starts if next_wednesday(9) < s < next_wednesday(11)]
    assert taken == []
    assert {next_wednesday(9), next_wednesday(11)} <= set(starts)
    assert {slot["vehicle_id"] for slot in slots} == {str(desk.car.id)}
    for start in (starts[0], starts[-1]):
        assert desk.book(start).status_code == 201


def test_free_slots_fit_the_package_and_the_person(desk: Desk, db: Session) -> None:
    scooter = add_vehicle(db, VehicleType.SCOOTER)
    query = {"enrollment_id": str(desk.enrollment.id)}

    slots = free_slots(desk, **query).json()

    cars = select(Vehicle.id).where(Vehicle.vehicle_type == VehicleType.CAR)
    assert {slot["vehicle_id"] for slot in slots} <= set(map(str, db.scalars(cars)))
    wrong = free_slots(desk, vehicle_id=str(scooter.id), **query)
    assert wrong.status_code == 409
    assert free_slots(desk, vehicle_id=str(uuid4())).status_code == 404
    stranger = auth(add_user(db, UserRole.LEARNER))
    assert free_slots(desk, stranger).status_code == 403


def test_lists_show_only_what_can_be_booked(desk: Desk, db: Session) -> None:
    broken, gone, off = add_vehicle(db), add_instructor(db), add_simulator(db)
    simulator = add_simulator(db)
    broken.status = VehicleStatus.MAINTENANCE
    db.get_one(User, gone.user_id).is_active = False
    off.is_active = False
    db.commit()

    def listed(path: str) -> dict[str, dict[str, Any]]:
        rows = desk.api.get(f"{API}/{path}", headers=auth(desk.user)).json()
        return {row["id"]: row for row in rows}

    vehicles, instructors = listed("vehicles"), listed("instructors")
    assert str(desk.car.id) in vehicles and str(broken.id) not in vehicles
    assert str(gone.id) not in instructors
    # No phone or pay.
    assert set(instructors[str(desk.instructor.id)]) == {
        "id", "full_name", "gender", "shift_type", "weekly_off_days"
    }  # fmt: skip
    simulators = listed("simulators")
    assert str(simulator.id) in simulators and str(off.id) not in simulators


def test_a_lesson_cannot_start_without_its_proof_code(desk: Desk, db: Session) -> None:
    lesson = desk.direct(datetime.now(UTC) - timedelta(minutes=5))

    for action in ("start", "complete"):
        assert desk.act(lesson, action).status_code == 409

    row = db.scalars(select(Lesson).where(Lesson.reservation_id == UUID(lesson))).one()
    assert row.status == SessionStatus.BOOKED


def test_a_simulator_session_starts_on_time_and_completes_once(
    desk: Desk, db: Session
) -> None:
    desk.enrollment.simulator_quota = 1
    db.commit()
    booked = book_simulator(desk, add_simulator(db), next_wednesday(10)).json()
    assert desk.act(booked["id"], "start").status_code == 409

    reservation = db.get_one(Reservation, UUID(booked["id"]))
    reservation.start_at = datetime.now(UTC)
    reservation.end_at = reservation.start_at + timedelta(minutes=30)
    db.commit()

    codes = [
        desk.act(booked["id"], action).status_code
        for action in ("complete", "start", "start", "complete", "complete")
    ]
    assert codes == [409, 200, 409, 200, 409]


def test_schedule_can_be_filtered_by_status_and_learner(desk: Desk) -> None:
    lesson = desk.book(next_wednesday(10)).json()["id"]
    day = str(next_wednesday().date())
    params = {"start_date": day, "end_date": day, "learner_id": str(desk.learner.id)}

    def shown(status: str) -> list[str]:
        answer = desk.api.get(
            f"{API}/schedule", params=params | {"status": status}, headers=desk.headers
        )
        return [event["id"] for event in answer.json()["events"]]

    assert (shown("BOOKED"), shown("COMPLETED")) == ([lesson], [])


def test_home_pickup_keeps_its_address_and_a_longer_drive(
    desk: Desk, db: Session
) -> None:
    own = auth(desk.user)
    home = {"pickup_mode": "HOME"}
    assert desk.book(next_wednesday(8), own, **home).status_code == 422
    desk.learner.pickup_location = "Kothrud Depot"
    db.commit()

    booked = desk.book(next_wednesday(8), own, **home).json()
    assert booked["lesson"]["pickup_mode"] == "HOME"
    assert booked["lesson"]["pickup_address"] == "Kothrud Depot"
    assert booked["travel_buffer_min"] == 30
    elsewhere = desk.book(next_wednesday(10), own, pickup_address="Office", **home)
    assert elsewhere.json()["lesson"]["pickup_address"] == "Office"
    school = desk.book(next_wednesday(12), own).json()
    assert (school["travel_buffer_min"], school["lesson"]["pickup_mode"]) == (15, "SCHOOL")

    # Only the office knows the route well enough to set the time.
    assert desk.book(next_wednesday(14), own, travel_buffer_min=15).status_code == 403
    by_staff = desk.book(next_wednesday(14), travel_buffer_min=20, **home)
    assert by_staff.json()["travel_buffer_min"] == 20
    assert desk.book(next_wednesday(16), pickup_address="X").status_code == 422
    desk.enrollment.includes_home_pickup = False
    db.commit()
    assert desk.book(next_wednesday(16), **home).status_code == 409


def recurring(desk: Desk, start: datetime, headers=None, **body: Any) -> Response:
    return desk.api.post(
        f"{API}/learners/{desk.learner.id}/lessons/recurring",
        json={
            "vehicle_id": str(desk.car.id),
            "instructor_id": str(desk.instructor.id),
            "enrollment_id": str(desk.enrollment.id),
            "start_at": start.isoformat(),
        }
        | body,
        headers=headers or desk.headers,
    )


def test_recurring_lessons_take_five_days_or_none(desk: Desk, db: Session) -> None:
    def lessons() -> int:
        return len(
            db.scalars(select(Lesson).where(Lesson.learner_id == desk.learner.id)).all()
        )

    # Wednesday to Sunday, and Sunday is the instructor's day off.
    refused = recurring(desk, next_wednesday(), auth(desk.user))
    assert refused.status_code == 409
    assert refused.json()["message"].startswith("Sun")
    assert lessons() == 0

    monday = next_wednesday() + timedelta(days=5)
    booked = recurring(desk, monday, auth(desk.user))
    assert booked.status_code == 201, booked.text
    starts = [datetime.fromisoformat(row["start_at"]) for row in booked.json()]
    assert starts == [monday + timedelta(days=day) for day in range(5)]
    desk.enrollment.lesson_quota = 9
    db.commit()
    assert recurring(desk, monday + timedelta(hours=2)).status_code == 409
    assert lessons() == 5
    assert recurring(desk, monday, enrollment_id=None).status_code == 422


def test_slots_can_be_filtered_by_woman_instructor_and_pickup(
    desk: Desk, db: Session
) -> None:
    woman = add_instructor(db)
    woman.gender = Gender.FEMALE
    db.commit()
    query = {"enrollment_id": str(desk.enrollment.id)}
    women = set(
        map(str, db.scalars(select(Instructor.id).where(Instructor.gender == "FEMALE")))
    )
    day = {"date": str(next_wednesday().date())}

    for wanted in (True, False):
        desk.learner.wants_woman_instructor = not wanted
        db.commit()
        asked = query | {"wants_woman_instructor": wanted}
        slots = free_slots(desk, auth(desk.user), **asked).json()
        same = desk.api.get(
            f"{API}/availability", params=asked | day, headers=desk.headers
        ).json()["data"]["available_slots"]
        assert slots
        assert [s["start_at"] for s in slots] == [s["start_at"] for s in same]
        assert ({slot["instructor_id"] for slot in same} <= women) is wanted
        assert ({slot["instructor_id"] for slot in slots} <= women) is wanted

    desk.book(next_wednesday(10))
    chosen = query | {
        "vehicle_id": str(desk.car.id), "instructor_id": str(desk.instructor.id)
    }  # fmt: skip

    def starts(mode: str) -> list[datetime]:
        slots = free_slots(desk, pickup_mode=mode, **chosen).json()
        return [datetime.fromisoformat(slot["start_at"]) for slot in slots]

    # 45 minutes plus 30 for the drive must end before the 10:00 lesson.
    assert next_wednesday(9) in starts("SCHOOL")
    assert next_wednesday(9) not in starts("HOME")
    assert next_wednesday(8, 45) in starts("HOME")


def test_a_refresher_is_offered_in_the_vehicle_the_learner_wants(
    desk: Desk, db: Session
) -> None:
    scooter = add_vehicle(db, VehicleType.SCOOTER)
    scooters = set(
        map(str, db.scalars(select(Vehicle.id).where(Vehicle.vehicle_type == "SCOOTER")))
    )
    refresher = enroll(db, desk.learner, "REFRESHER")

    slots = free_slots(
        desk, enrollment_id=str(refresher.id), vehicle_type="SCOOTER"
    ).json()

    assert str(scooter.id) in scooters
    assert {slot["vehicle_id"] for slot in slots} <= scooters and slots


def test_a_broken_down_vehicle_is_not_offered_until_it_is_fixed(desk: Desk) -> None:
    report = desk.api.post(
        f"{API}/breakdowns",
        json={"vehicle_id": str(desk.car.id), "description": "Flat battery"},
        headers=desk.headers,
    ).json()
    query = {"enrollment_id": str(desk.enrollment.id), "vehicle_id": str(desk.car.id)}

    assert desk.book(next_wednesday()).status_code == 409
    assert free_slots(desk, **query).json() == []
    desk.api.post(f"{API}/breakdowns/{report['id']}/resolve", headers=desk.headers)
    assert free_slots(desk, **query).json()
    assert desk.book(next_wednesday()).status_code == 201


def test_an_instructor_cannot_book_through_the_general_endpoint(desk: Desk) -> None:
    desk.book(next_wednesday(8))
    body = {
        "learner_id": str(desk.learner.id),
        "vehicle_id": str(desk.car.id),
        "instructor_id": str(desk.instructor.id),
        "enrollment_id": str(desk.enrollment.id),
        "start_at": next_wednesday(12).isoformat(),
    }
    teacher = auth(desk.db.get_one(User, desk.instructor.user_id))

    def book(headers: dict[str, str]) -> int:
        return desk.api.post(f"{API}/bookings", json=body, headers=headers).status_code

    assert book(teacher) == 403
    assert book(auth(desk.user)) == 201


@pytest.mark.parametrize(
    "shift, first, last",
    [
        (ShiftType.MORNING, (6, 0), (12, 15)),
        (ShiftType.EVENING, (13, 0), (19, 15)),
        (ShiftType.SPLIT, (6, 0), (19, 15)),
    ],
)
def test_lessons_stay_within_the_instructors_shift(
    desk: Desk, db: Session, shift: ShiftType, first: tuple, last: tuple
) -> None:
    desk.instructor.shift_type = shift
    db.commit()
    slots = free_slots(
        desk,
        enrollment_id=str(desk.enrollment.id),
        vehicle_id=str(desk.car.id),
        instructor_id=str(desk.instructor.id),
    ).json()
    starts = [datetime.fromisoformat(slot["start_at"]) for slot in slots]
    assert (starts[0], starts[-1]) == (next_wednesday(*first), next_wednesday(*last))

    # Runs past 13:00, when the morning shift ends and the evening shift starts.
    across = desk.book(next_wednesday(12, 30))
    if shift == ShiftType.SPLIT:
        assert next_wednesday(12, 30) in starts
        assert across.status_code == 201
    else:
        assert across.status_code == 409
        assert across.json()["message"] == "This is outside the instructor's shift."
        assert desk.book(next_wednesday(*first)).status_code == 201
