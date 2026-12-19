"""copy package extras to enrollments

Revision ID: 0004_enrollment_extras
Revises: 0003
Create Date: 2026-12-19 21:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0004_enrollment_extras'
down_revision: Union[str, None] = '0003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

EXTRAS = (
    'includes_road_signs',
    'includes_theory_classes',
    'includes_home_pickup',
    'includes_licence_help',
)


def upgrade() -> None:
    for name in EXTRAS:
        op.add_column('enrollments', sa.Column(name, sa.Boolean(), nullable=True))
    # Existing enrollments get what their package includes today, the best record there is.
    op.execute(
        "UPDATE enrollments SET "
        + ", ".join(f"{name} = packages.{name}" for name in EXTRAS)
        + " FROM packages WHERE packages.id = enrollments.package_id"
    )
    for name in EXTRAS:
        op.alter_column('enrollments', name, nullable=False)


def downgrade() -> None:
    for name in EXTRAS:
        op.drop_column('enrollments', name)
