from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_roles, require_staff
from app.models import User
from app.models.identity import UserRole
from app.models.training import ProofPhase
from app.schemas.differentiators import (
    ProofCode,
    ProofException,
    ProofResult,
    ProofVerify,
)
from app.services import lesson_proofs

router = APIRouter(prefix="/lessons/{lesson_id}/proofs/{phase}", tags=["lesson proof"])


@router.post("/code", summary="Learner: get the code to show the instructor")
def issue_code(
    lesson_id: UUID,
    phase: ProofPhase,
    user: User = Depends(require_roles(UserRole.LEARNER)),
    db: Session = Depends(get_db),
) -> ProofCode:
    code, expires_at = lesson_proofs.issue_code(db, user, lesson_id, phase)
    db.commit()
    return ProofCode(
        code=code,
        qr_payload=f"firstgear:{lesson_id}:{phase}:{code}",
        expires_at=expires_at,
    )


@router.post("/verify", summary="Instructor: start or end the lesson with the code")
def verify_code(
    lesson_id: UUID,
    phase: ProofPhase,
    body: ProofVerify,
    user: User = Depends(require_roles(UserRole.INSTRUCTOR)),
    db: Session = Depends(get_db),
) -> ProofResult:
    lesson = lesson_proofs.verify_code(db, user, lesson_id, phase, **body.model_dump())
    db.commit()
    return ProofResult(phase=phase, lesson_status=lesson.status)


@router.post("/exception", summary="Office: start or end a lesson without a code")
def make_exception(
    lesson_id: UUID,
    phase: ProofPhase,
    body: ProofException,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> ProofResult:
    lesson = lesson_proofs.make_exception(
        db, user, lesson_id, phase, **body.model_dump()
    )
    db.commit()
    return ProofResult(phase=phase, lesson_status=lesson.status)
