from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_roles, require_staff
from app.models import ReadinessScore, User
from app.models.identity import UserRole
from app.schemas.differentiators import (
    AtRiskLearner,
    ReadinessOut,
    WeightsIn,
    WeightsOut,
)
from app.services import readiness

router = APIRouter(tags=["test readiness"])


@router.post(
    "/enrollments/{enrollment_id}/readiness",
    status_code=201,
    summary="Work out and save the advisory score",
    dependencies=[Depends(require_staff)],
)
def save_score(enrollment_id: UUID, db: Session = Depends(get_db)) -> ReadinessOut:
    score = readiness.save_score(db, enrollment_id)
    db.commit()
    return ReadinessOut.model_validate(score)


@router.get(
    "/enrollments/{enrollment_id}/readiness",
    summary="Saved scores, newest first",
    dependencies=[Depends(require_staff)],
)
def list_scores(
    enrollment_id: UUID, db: Session = Depends(get_db)
) -> list[ReadinessOut]:
    scores = db.scalars(
        select(ReadinessScore)
        .where(ReadinessScore.enrollment_id == enrollment_id)
        .order_by(ReadinessScore.computed_at.desc())
        .limit(50)
    )
    return [ReadinessOut.model_validate(score) for score in scores]


@router.get(
    "/readiness/at-risk",
    summary="Learners with a test in 10 days who score below 75% or lack inputs",
    dependencies=[Depends(require_staff)],
)
def at_risk(db: Session = Depends(get_db)) -> list[AtRiskLearner]:
    return [
        AtRiskLearner(
            learner_id=learner.id,
            learner_name=learner.full_name,
            readiness=ReadinessOut.model_validate(score),
        )
        for learner, score in readiness.at_risk(db)
    ]


@router.get(
    "/readiness/weights",
    summary="The weights in use",
    dependencies=[Depends(require_staff)],
)
def get_weights(db: Session = Depends(get_db)) -> WeightsOut:
    return WeightsOut.model_validate(readiness.current_weights(db))


@router.put("/readiness/weights", summary="Owner: change the weights for new scores")
def set_weights(
    body: WeightsIn,
    user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
) -> WeightsOut:
    weights = readiness.set_weights(db, user, body.model_dump())
    db.commit()
    return WeightsOut.model_validate(weights)
