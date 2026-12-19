"""foundation schema

Revision ID: 0001
Revises: 
Create Date: 2026-12-19 10:36:09.476602

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = '0001'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Used by two tables, so it is created once here instead of by create_table.
vehicle_type = postgresql.ENUM('CAR', 'SCOOTER', name='vehicle_type', create_type=False)


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist;")
    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto;")
    vehicle_type.create(op.get_bind())

    op.create_table('otp_sessions',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('phone', sa.String(length=16), nullable=False),
    sa.Column('otp_hash', sa.String(length=255), nullable=False),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('attempts', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('consumed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("phone ~ '^\\+[1-9][0-9]{7,14}$'", name=op.f('ck_otp_sessions_phone_e164')),
    sa.CheckConstraint('attempts >= 0', name=op.f('ck_otp_sessions_attempts_non_negative')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_otp_sessions'))
    )
    op.create_index(op.f('ix_otp_sessions_phone_created_at'), 'otp_sessions', ['phone', 'created_at'], unique=False)
    op.create_table('outbox_events',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('event_type', sa.String(length=100), nullable=False),
    sa.Column('payload', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('idempotency_key', sa.String(length=255), nullable=False),
    sa.Column('status', sa.Enum('PENDING', 'DELIVERED', 'FAILED', name='outbox_status'), server_default='PENDING', nullable=False),
    sa.Column('retry_count', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('next_retry_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('retry_count >= 0', name=op.f('ck_outbox_events_retry_count_non_negative')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_outbox_events')),
    sa.UniqueConstraint('idempotency_key', name=op.f('uq_outbox_events_idempotency_key'))
    )
    op.create_index('ix_outbox_events_due', 'outbox_events', ['next_retry_at'], unique=False, postgresql_where=sa.text("status = 'PENDING'"))
    op.create_table('packages',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('code', sa.String(length=50), nullable=False),
    sa.Column('name', sa.String(length=100), nullable=False),
    sa.Column('vehicle_type', vehicle_type, nullable=True),
    sa.Column('price', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('lesson_quota', sa.Integer(), nullable=False),
    sa.Column('lesson_duration_min', sa.Integer(), nullable=False),
    sa.Column('simulator_quota', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('extra_lesson_rate', sa.Numeric(precision=10, scale=2), nullable=True),
    sa.Column('allow_late_cancel_deduction', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('includes_road_signs', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('includes_theory_classes', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('includes_home_pickup', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('includes_licence_help', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('lesson_quota > 0 AND lesson_duration_min > 0 AND simulator_quota >= 0', name=op.f('ck_packages_quotas')),
    sa.CheckConstraint('price >= 0 AND extra_lesson_rate >= 0', name=op.f('ck_packages_money')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_packages')),
    sa.UniqueConstraint('code', name=op.f('uq_packages_code'))
    )
    op.create_table('users',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('full_name', sa.String(length=200), nullable=False),
    sa.Column('phone', sa.String(length=16), nullable=False),
    sa.Column('role', sa.Enum('OWNER', 'OFFICER', 'INSTRUCTOR', 'LEARNER', 'PARENT', name='user_role'), nullable=False),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("phone ~ '^\\+[1-9][0-9]{7,14}$'", name=op.f('ck_users_phone_e164')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_users')),
    sa.UniqueConstraint('phone', name=op.f('uq_users_phone'))
    )
    op.create_table('audit_events',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('actor_user_id', sa.Uuid(), nullable=True),
    sa.Column('action', sa.String(length=100), nullable=False),
    sa.Column('entity_type', sa.String(length=100), nullable=False),
    sa.Column('entity_id', sa.Uuid(), nullable=False),
    sa.Column('details', postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'{}'::jsonb"), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['actor_user_id'], ['users.id'], name=op.f('fk_audit_events_actor_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_audit_events'))
    )
    op.create_index(op.f('ix_audit_events_entity_type_entity_id_created_at'), 'audit_events', ['entity_type', 'entity_id', 'created_at'], unique=False)
    op.create_table('learners',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=True),
    sa.Column('full_name', sa.String(length=200), nullable=False),
    sa.Column('phone', sa.String(length=16), nullable=False),
    sa.Column('status', sa.Enum('ENQUIRY', 'TRIAL', 'ENROLLED', 'COLD_CLOSED', name='learner_status'), server_default='ENQUIRY', nullable=False),
    sa.Column('vehicle_pref', vehicle_type, nullable=True),
    sa.Column('wants_woman_instructor', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('pickup_location', sa.String(length=500), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("phone ~ '^\\+[1-9][0-9]{7,14}$'", name=op.f('ck_learners_phone_e164')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_learners_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_learners')),
    sa.UniqueConstraint('user_id', name=op.f('uq_learners_user_id'))
    )
    op.create_index(op.f('ix_learners_phone'), 'learners', ['phone'], unique=False)
    op.create_index(op.f('ix_learners_status'), 'learners', ['status'], unique=False)
    op.create_table('enrollments',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('package_id', sa.Uuid(), nullable=False),
    sa.Column('status', sa.Enum('ACTIVE', 'COMPLETED', 'CANCELLED', name='enrollment_status'), server_default='ACTIVE', nullable=False),
    sa.Column('lesson_quota', sa.Integer(), nullable=False),
    sa.Column('lesson_duration_min', sa.Integer(), nullable=False),
    sa.Column('simulator_quota', sa.Integer(), nullable=False),
    sa.Column('agreed_price', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('extra_lesson_rate', sa.Numeric(precision=10, scale=2), nullable=True),
    sa.Column('allow_late_cancel_deduction', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('agreed_price >= 0 AND extra_lesson_rate >= 0', name=op.f('ck_enrollments_money')),
    sa.CheckConstraint('lesson_quota > 0 AND lesson_duration_min > 0 AND simulator_quota >= 0', name=op.f('ck_enrollments_quotas')),
    sa.ForeignKeyConstraint(['learner_id'], ['learners.id'], name=op.f('fk_enrollments_learner_id_learners')),
    sa.ForeignKeyConstraint(['package_id'], ['packages.id'], name=op.f('fk_enrollments_package_id_packages')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_enrollments'))
    )
    op.create_index(op.f('ix_enrollments_learner_id'), 'enrollments', ['learner_id'], unique=False)
    op.create_index(op.f('ix_enrollments_package_id'), 'enrollments', ['package_id'], unique=False)
    op.create_table('learner_documents',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('document_type', sa.Enum('ID_PROOF', 'ADDRESS_PROOF', 'PHOTO', 'E_SIGNATURE', name='document_type'), nullable=False),
    sa.Column('object_key', sa.String(length=1024), nullable=False),
    sa.Column('status', sa.Enum('PENDING', 'VERIFIED', 'REJECTED', name='verification_status'), server_default='PENDING', nullable=False),
    sa.Column('reviewed_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("(status = 'PENDING') = (reviewed_at IS NULL) AND (reviewed_at IS NULL) = (reviewed_by_user_id IS NULL)", name=op.f('ck_learner_documents_review_recorded')),
    sa.ForeignKeyConstraint(['learner_id'], ['learners.id'], name=op.f('fk_learner_documents_learner_id_learners')),
    sa.ForeignKeyConstraint(['reviewed_by_user_id'], ['users.id'], name=op.f('fk_learner_documents_reviewed_by_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_learner_documents')),
    sa.UniqueConstraint('object_key', name=op.f('uq_learner_documents_object_key'))
    )
    op.create_index(op.f('ix_learner_documents_learner_id'), 'learner_documents', ['learner_id'], unique=False)
    op.create_table('parent_learner_links',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('parent_user_id', sa.Uuid(), nullable=False),
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('consent_granted_by_learner', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('consent_timestamp', sa.DateTime(timezone=True), nullable=True),
    sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('consent_granted_by_learner = (consent_timestamp IS NOT NULL)', name=op.f('ck_parent_learner_links_consent_has_timestamp')),
    sa.ForeignKeyConstraint(['learner_id'], ['learners.id'], name=op.f('fk_parent_learner_links_learner_id_learners')),
    sa.ForeignKeyConstraint(['parent_user_id'], ['users.id'], name=op.f('fk_parent_learner_links_parent_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_parent_learner_links'))
    )
    op.create_index(op.f('ix_parent_learner_links_learner_id'), 'parent_learner_links', ['learner_id'], unique=False)
    op.create_index('uq_parent_learner_links_active', 'parent_learner_links', ['parent_user_id', 'learner_id'], unique=True, postgresql_where=sa.text('revoked_at IS NULL'))

    op.execute("""
        CREATE FUNCTION reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
        END $$
    """)
    op.execute("""
        CREATE TRIGGER audit_events_append_only
        BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_events
        FOR EACH STATEMENT EXECUTE FUNCTION reject_change()
    """)


def downgrade() -> None:
    op.drop_index('uq_parent_learner_links_active', table_name='parent_learner_links', postgresql_where=sa.text('revoked_at IS NULL'))
    op.drop_index(op.f('ix_parent_learner_links_learner_id'), table_name='parent_learner_links')
    op.drop_table('parent_learner_links')
    op.drop_index(op.f('ix_learner_documents_learner_id'), table_name='learner_documents')
    op.drop_table('learner_documents')
    op.drop_index(op.f('ix_enrollments_package_id'), table_name='enrollments')
    op.drop_index(op.f('ix_enrollments_learner_id'), table_name='enrollments')
    op.drop_table('enrollments')
    op.drop_index(op.f('ix_learners_status'), table_name='learners')
    op.drop_index(op.f('ix_learners_phone'), table_name='learners')
    op.drop_table('learners')
    op.drop_index(op.f('ix_audit_events_entity_type_entity_id_created_at'), table_name='audit_events')
    op.drop_table('audit_events')
    op.drop_table('users')
    op.drop_table('packages')
    op.drop_index('ix_outbox_events_due', table_name='outbox_events', postgresql_where=sa.text("status = 'PENDING'"))
    op.drop_table('outbox_events')
    op.drop_index(op.f('ix_otp_sessions_phone_created_at'), table_name='otp_sessions')
    op.drop_table('otp_sessions')

    # Dropping a table leaves its enum types behind. The extensions stay: init.sql also owns them.
    op.execute("DROP FUNCTION reject_change()")
    op.execute(
        "DROP TYPE outbox_status, vehicle_type, user_role, learner_status,"
        " enrollment_status, document_type, verification_status"
    )
