from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class SchedulingRecommendationRequest(BaseModel):
    learner_id: UUID
    start_date: date
    vehicle_type: Literal["CAR", "SCOOTER"] | None = None
    wants_woman_instructor: bool = False


class SchedulingSuggestion(BaseModel):
    proposed_date: date
    proposed_start_time: str
    proposed_end_time: str
    suggested_instructor: UUID | None = None
    suggested_vehicle: UUID | None = None
    reason: str
    relevant_constraints: list[str]
    availability_status: Literal["AVAILABLE"]


class RiskAlert(BaseModel):
    learner_id: UUID
    risk_category: str
    risk_score: int = Field(ge=0, le=100)
    triggered_rules: list[str]
    supporting_evidence: dict[str, int | str | bool]
    recommended_follow_up_action: str
