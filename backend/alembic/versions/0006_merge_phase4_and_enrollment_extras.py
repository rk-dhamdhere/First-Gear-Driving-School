"""merge Phase 4 and enrollment extras

Revision ID: 0006
Revises: 0004_enrollment_extras, 0005
Create Date: 2026-12-19 22:30:00

"""
from typing import Sequence, Union


revision: str = '0006'
down_revision: Union[str, Sequence[str], None] = ('0004_enrollment_extras', '0005')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
