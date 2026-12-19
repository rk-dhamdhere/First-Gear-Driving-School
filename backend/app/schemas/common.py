from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints

# E.164, the same rule as the database check on phones.
Phone = Annotated[str, StringConstraints(pattern=r"^\+[1-9][0-9]{7,14}$")]
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]


class OrmModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)
