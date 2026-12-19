from datetime import datetime
from typing import Annotated, Self
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.schemas.common import Name, OrmModel

LongText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
]
Topic = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
Options = Annotated[list[Name], Field(min_length=2, max_length=6)]


def _check_answer(options: list[str], correct_option: int) -> None:
    if len(set(options)) != len(options):
        raise ValueError("The options must be different.")
    if correct_option >= len(options):
        raise ValueError("correct_option must be the position of an option, from 0.")


class QuestionCreate(BaseModel):
    question: LongText
    topic: Topic
    options: Options
    correct_option: int = Field(ge=0)
    explanation: LongText | None = None

    @model_validator(mode="after")
    def check(self) -> Self:
        _check_answer(self.options, self.correct_option)
        return self


class QuestionUpdate(BaseModel):
    """Only the fields sent are changed; the None defaults are never stored."""

    question: LongText = None
    topic: Topic = None
    options: Options = None
    correct_option: int = Field(default=None, ge=0)
    explanation: LongText | None = None
    is_active: bool = None

    @model_validator(mode="after")
    def check(self) -> Self:
        if len({"options", "correct_option"} & self.model_fields_set) == 1:
            raise ValueError("Send options and correct_option together.")
        if self.options:
            _check_answer(self.options, self.correct_option)
        return self


class QuestionOut(OrmModel):
    id: UUID
    question: str
    topic: str
    options: list[str]
    correct_option: int
    explanation: str | None
    is_active: bool


class ExamCreate(BaseModel):
    title: Name
    duration_min: int = Field(ge=1, le=180)
    pass_percent: int = Field(ge=1, le=100)
    # In the order the learner sees them.
    question_ids: list[UUID] = Field(min_length=1, max_length=100)

    @model_validator(mode="after")
    def check(self) -> Self:
        if len(set(self.question_ids)) != len(self.question_ids):
            raise ValueError("A question can be in an exam only once.")
        return self


class ExamOut(OrmModel):
    id: UUID
    title: str
    duration_min: int
    pass_percent: int
    question_count: int


class ExamDetailOut(ExamOut):
    # With the answers, so only for staff and instructors.
    questions: list[QuestionOut] | None = None


class AttemptQuestion(OrmModel):
    """No answer here: this is what the learner sees during the exam."""

    id: UUID
    question: str
    topic: str
    options: list[str]


class AttemptOut(BaseModel):
    id: UUID
    exam_id: UUID
    started_at: datetime
    expires_at: datetime
    questions: list[AttemptQuestion]


class AttemptSubmit(BaseModel):
    # {question ID: position of the chosen option}. One left out counts as wrong.
    answers: dict[UUID, Annotated[int, Field(ge=0)]]


class MarkedAnswer(BaseModel):
    question_id: UUID
    question: str
    options: list[str]
    chosen_option: int | None
    correct_option: int
    explanation: str | None


class ResultOut(BaseModel):
    attempt_id: UUID
    exam_id: UUID
    learner_id: UUID
    correct_answers: int
    total_questions: int
    percentage: float
    passed: bool
    submitted_at: datetime
    answers: list[MarkedAnswer]
