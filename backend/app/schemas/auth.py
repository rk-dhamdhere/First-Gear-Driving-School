from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, StringConstraints

from app.models.identity import UserRole
from app.schemas.common import OrmModel, Phone


class OtpRequest(BaseModel):
    phone: Phone


class OtpVerify(BaseModel):
    phone: Phone
    code: Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]


class UserOut(OrmModel):
    id: UUID
    full_name: str
    phone: str
    role: UserRole


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
