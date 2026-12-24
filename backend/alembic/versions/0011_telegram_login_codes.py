"""login codes on telegram

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-23 10:00:00

"""
from typing import Sequence, Union

from alembic import op


revision: str = '0011'
down_revision: Union[str, None] = '0010'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TYPE notification_channel ADD VALUE IF NOT EXISTS 'TELEGRAM'")


def downgrade() -> None:
    # PostgreSQL cannot drop an enum value, and an unused one does no harm.
    pass
