"""enquiry follow-ups and outbox claims

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-19 18:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '0003'
down_revision: Union[str, None] = '0002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('learners', sa.Column('follow_up_opted_out_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('outbox_events', sa.Column('claimed_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('outbox_events', sa.Column('last_error', sa.Text(), nullable=True))
    op.create_table('follow_up_logs',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('step', sa.Enum('DAY_1', 'WEEK_1', 'WEEK_2', name='follow_up_step'), nullable=False),
    sa.Column('due_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('notification_id', sa.Uuid(), nullable=True),
    sa.Column('stop_reason', sa.Enum('CONVERTED', 'OPTED_OUT', 'CLOSED', 'SUPERSEDED', name='follow_up_stop_reason'), nullable=True),
    sa.Column('stopped_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('(stop_reason IS NULL) = (stopped_at IS NULL)', name=op.f('ck_follow_up_logs_stop_recorded')),
    sa.ForeignKeyConstraint(['learner_id'], ['learners.id'], name=op.f('fk_follow_up_logs_learner_id_learners')),
    sa.ForeignKeyConstraint(['notification_id'], ['notifications.id'], name=op.f('fk_follow_up_logs_notification_id_notifications')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_follow_up_logs')),
    sa.UniqueConstraint('learner_id', 'step', name=op.f('uq_follow_up_logs_learner_id_step')),
    sa.UniqueConstraint('notification_id', name=op.f('uq_follow_up_logs_notification_id'))
    )
    op.create_index('ix_follow_up_logs_open', 'follow_up_logs', ['due_at'], unique=False, postgresql_where=sa.text('notification_id IS NULL AND stop_reason IS NULL'))


def downgrade() -> None:
    op.drop_index('ix_follow_up_logs_open', table_name='follow_up_logs', postgresql_where=sa.text('notification_id IS NULL AND stop_reason IS NULL'))
    op.drop_table('follow_up_logs')
    op.drop_column('outbox_events', 'last_error')
    op.drop_column('outbox_events', 'claimed_at')
    op.drop_column('learners', 'follow_up_opted_out_at')

    # Dropping a table leaves its enum types behind.
    op.execute("DROP TYPE follow_up_step, follow_up_stop_reason")
