from datetime import datetime, time
from typing import Self
from uuid import UUID

from pydantic import BaseModel, model_validator

from app.schemas.common import OrmModel


class WaitlistJoin(BaseModel):
    enrollment_id: UUID
    # School time of day in which a lesson may start, such as 07:00 to 08:00.
    from_time: time
    to_time: time

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.from_time.tzinfo or self.to_time.tzinfo:
            raise ValueError("Give times without a timezone: they are in school time.")
        if self.from_time >= self.to_time:
            raise ValueError("to_time must be after from_time.")
        return self


class WaitlistEntryOut(OrmModel):
    id: UUID
    enrollment_id: UUID
    from_time: time
    to_time: time
    created_at: datetime


class WaitlistOfferOut(OrmModel):
    id: UUID
    start_at: datetime
    end_at: datetime
    expires_at: datetime


class WaitlistOut(BaseModel):
    entries: list[WaitlistEntryOut]
    # Those that can still be accepted.
    offers: list[WaitlistOfferOut]
