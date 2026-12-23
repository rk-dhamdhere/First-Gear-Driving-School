"""email addresses for messages

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-21 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0010'
down_revision: Union[str, None] = '0009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('email', sa.String(length=320), nullable=True))
    op.add_column('learners', sa.Column('email', sa.String(length=320), nullable=True))


def downgrade() -> None:
    op.drop_column('learners', 'email')
    op.drop_column('users', 'email')
