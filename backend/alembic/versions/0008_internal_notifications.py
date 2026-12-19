"""internal notifications

Revision ID: 0008
Revises: 0007

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0008'
down_revision: Union[str, None] = '0007'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('internal_notifications',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('audience_role', sa.String(length=20), nullable=True),
    sa.Column('audience_user_id', sa.Uuid(), nullable=True),
    sa.Column('learner_id', sa.Uuid(), nullable=True),
    sa.Column('category', sa.String(length=50), nullable=False),
    sa.Column('severity', sa.Enum('INFO', 'WARNING', 'CRITICAL', name='notification_severity'), server_default='INFO', nullable=False),
    sa.Column('title', sa.String(length=200), nullable=False),
    sa.Column('body', sa.Text(), nullable=False),
    sa.Column('entity_type', sa.String(length=100), nullable=True),
    sa.Column('entity_id', sa.Uuid(), nullable=True),
    sa.Column('read_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('acknowledged_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('acknowledged_at IS NULL OR read_at IS NOT NULL', name=op.f('ck_internal_notifications_notification_ack_requires_read')),
    sa.ForeignKeyConstraint(['audience_user_id'], ['users.id'], name=op.f('fk_internal_notifications_audience_user_id_users')),
    sa.ForeignKeyConstraint(['learner_id'], ['learners.id'], name=op.f('fk_internal_notifications_learner_id_learners')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_internal_notifications'))
    )
    op.create_index('ix_internal_notifications_role_unread', 'internal_notifications', ['audience_role', 'read_at'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_internal_notifications_role_unread', table_name='internal_notifications')
    op.drop_table('internal_notifications')
    op.execute('DROP TYPE notification_severity')
