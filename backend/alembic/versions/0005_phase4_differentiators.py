"""phase 4 differentiators

Revision ID: 0005
Revises: 0003
Create Date: 2026-12-19 13:46:10.236463

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = '0005'
# 0004 is enrollment_extras on feature/backend-auth-onboarding. Join both with `alembic merge` in dev.
down_revision: Union[str, None] = '0003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('readiness_weights',
    sa.Column('version', sa.Integer(), sa.Identity(always=False), nullable=False),
    sa.Column('mock_tests', sa.Integer(), nullable=False),
    sa.Column('simulator', sa.Integer(), nullable=False),
    sa.Column('attendance', sa.Integer(), nullable=False),
    sa.Column('skills', sa.Integer(), nullable=False),
    sa.Column('created_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('mock_tests >= 0 AND simulator >= 0 AND attendance >= 0 AND skills >= 0 AND mock_tests + simulator + attendance + skills = 100', name=op.f('ck_readiness_weights_sum_to_100')),
    sa.CheckConstraint('simulator < 100', name=op.f('ck_readiness_weights_not_simulator_only')),
    sa.ForeignKeyConstraint(['created_by_user_id'], ['users.id'], name=op.f('fk_readiness_weights_created_by_user_id_users')),
    sa.PrimaryKeyConstraint('version', name=op.f('pk_readiness_weights'))
    )
    op.execute('INSERT INTO readiness_weights (mock_tests, simulator, attendance, skills) VALUES (35, 15, 20, 30)')
    op.create_table('course_sign_offs',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('enrollment_id', sa.Uuid(), nullable=False),
    sa.Column('instructor_id', sa.Uuid(), nullable=False),
    sa.Column('public_note', sa.Text(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['enrollment_id'], ['enrollments.id'], name=op.f('fk_course_sign_offs_enrollment_id_enrollments')),
    sa.ForeignKeyConstraint(['instructor_id'], ['instructors.id'], name=op.f('fk_course_sign_offs_instructor_id_instructors')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_course_sign_offs')),
    sa.UniqueConstraint('enrollment_id', name=op.f('uq_course_sign_offs_enrollment_id'))
    )
    op.create_table('driving_passports',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('enrollment_id', sa.Uuid(), nullable=False),
    sa.Column('token_hash', sa.String(length=64), nullable=False),
    sa.Column('consented_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('expires_at > consented_at', name=op.f('ck_driving_passports_expires_after_consent')),
    sa.ForeignKeyConstraint(['enrollment_id'], ['enrollments.id'], name=op.f('fk_driving_passports_enrollment_id_enrollments')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_driving_passports')),
    sa.UniqueConstraint('token_hash', name=op.f('uq_driving_passports_token_hash'))
    )
    op.create_index(op.f('ix_driving_passports_enrollment_id'), 'driving_passports', ['enrollment_id'], unique=False)
    op.create_table('impact_alerts',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('vehicle_id', sa.Uuid(), nullable=False),
    sa.Column('reservation_id', sa.Uuid(), nullable=False),
    sa.Column('occurred_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('g_force', sa.Float(), nullable=False),
    sa.Column('latitude', sa.Float(), nullable=True),
    sa.Column('longitude', sa.Float(), nullable=True),
    sa.Column('is_simulated', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('outcome', sa.Enum('CONFIRMED', 'FALSE_ALARM', name='impact_outcome'), nullable=True),
    sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('reviewed_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('g_force > 0', name=op.f('ck_impact_alerts_g_force_positive')),
    sa.CheckConstraint('is_simulated', name=op.f('ck_impact_alerts_simulated_only')),
    sa.CheckConstraint('num_nonnulls(outcome, reviewed_at, reviewed_by_user_id) IN (0, 3)', name=op.f('ck_impact_alerts_review_recorded')),
    sa.ForeignKeyConstraint(['reservation_id'], ['reservations.id'], name=op.f('fk_impact_alerts_reservation_id_reservations')),
    sa.ForeignKeyConstraint(['reviewed_by_user_id'], ['users.id'], name=op.f('fk_impact_alerts_reviewed_by_user_id_users')),
    sa.ForeignKeyConstraint(['vehicle_id'], ['vehicles.id'], name=op.f('fk_impact_alerts_vehicle_id_vehicles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_impact_alerts'))
    )
    op.create_index(op.f('ix_impact_alerts_vehicle_id'), 'impact_alerts', ['vehicle_id'], unique=False)
    op.create_table('payment_links',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('enrollment_id', sa.Uuid(), nullable=False),
    sa.Column('provider', sa.Enum('RAZORPAY', 'CASHFREE', name='payment_provider'), nullable=False),
    sa.Column('amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('created_by_user_id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('amount > 0', name=op.f('ck_payment_links_money')),
    sa.ForeignKeyConstraint(['created_by_user_id'], ['users.id'], name=op.f('fk_payment_links_created_by_user_id_users')),
    sa.ForeignKeyConstraint(['enrollment_id'], ['enrollments.id'], name=op.f('fk_payment_links_enrollment_id_enrollments')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_payment_links'))
    )
    op.create_index(op.f('ix_payment_links_enrollment_id'), 'payment_links', ['enrollment_id'], unique=False)
    op.create_table('readiness_scores',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('enrollment_id', sa.Uuid(), nullable=False),
    sa.Column('score', sa.Numeric(precision=4, scale=1), nullable=True),
    sa.Column('weights_version', sa.Integer(), nullable=False),
    sa.Column('score_version', sa.Integer(), nullable=False),
    sa.Column('inputs', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('missing_inputs', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('test_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('flag', sa.Enum('BELOW_THRESHOLD', 'MISSING_INPUTS', name='readiness_flag'), nullable=True),
    sa.Column('computed_at', sa.DateTime(timezone=True), nullable=False),
    sa.CheckConstraint('(score IS NULL) = (jsonb_array_length(missing_inputs) > 0)', name=op.f('ck_readiness_scores_no_score_when_inputs_missing')),
    sa.CheckConstraint('score BETWEEN 0 AND 100', name=op.f('ck_readiness_scores_score_in_range')),
    sa.ForeignKeyConstraint(['enrollment_id'], ['enrollments.id'], name=op.f('fk_readiness_scores_enrollment_id_enrollments')),
    sa.ForeignKeyConstraint(['weights_version'], ['readiness_weights.version'], name=op.f('fk_readiness_scores_weights_version_readiness_weights')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_readiness_scores'))
    )
    op.create_index(op.f('ix_readiness_scores_enrollment_id_computed_at'), 'readiness_scores', ['enrollment_id', 'computed_at'], unique=False)
    op.create_table('telemetry_pings',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('vehicle_id', sa.Uuid(), nullable=False),
    sa.Column('reservation_id', sa.Uuid(), nullable=False),
    sa.Column('recorded_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('latitude', sa.Float(), nullable=False),
    sa.Column('longitude', sa.Float(), nullable=False),
    sa.Column('speed_kmh', sa.Float(), nullable=False),
    sa.Column('is_simulated', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.CheckConstraint('is_simulated', name=op.f('ck_telemetry_pings_simulated_only')),
    sa.CheckConstraint('latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180 AND speed_kmh >= 0', name=op.f('ck_telemetry_pings_in_range')),
    sa.ForeignKeyConstraint(['reservation_id'], ['reservations.id'], name=op.f('fk_telemetry_pings_reservation_id_reservations')),
    sa.ForeignKeyConstraint(['vehicle_id'], ['vehicles.id'], name=op.f('fk_telemetry_pings_vehicle_id_vehicles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_telemetry_pings'))
    )
    op.create_index(op.f('ix_telemetry_pings_reservation_id_recorded_at'), 'telemetry_pings', ['reservation_id', 'recorded_at'], unique=False)
    op.create_table('lesson_proofs',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('lesson_id', sa.Uuid(), nullable=False),
    sa.Column('phase', sa.Enum('START', 'END', name='proof_phase'), nullable=False),
    sa.Column('code_hash', sa.String(length=64), nullable=True),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('attempts', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('verified_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('verified_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('exception_reason', sa.Text(), nullable=True),
    sa.Column('odometer_km', sa.Integer(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('(verified_at IS NULL) = (verified_by_user_id IS NULL)', name=op.f('ck_lesson_proofs_verification_recorded')),
    sa.CheckConstraint('attempts >= 0 AND odometer_km >= 0', name=op.f('ck_lesson_proofs_non_negative')),
    sa.CheckConstraint('num_nonnulls(code_hash, expires_at) = 2 OR (exception_reason IS NOT NULL AND verified_at IS NOT NULL)', name=op.f('ck_lesson_proofs_code_or_exception')),
    sa.ForeignKeyConstraint(['lesson_id'], ['lessons.id'], name=op.f('fk_lesson_proofs_lesson_id_lessons')),
    sa.ForeignKeyConstraint(['verified_by_user_id'], ['users.id'], name=op.f('fk_lesson_proofs_verified_by_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_lesson_proofs')),
    sa.UniqueConstraint('lesson_id', 'phase', name=op.f('uq_lesson_proofs_lesson_id_phase'))
    )
    op.add_column('payments', sa.Column('provider_txn_id', sa.String(length=255), nullable=True))
    op.create_unique_constraint(op.f('uq_payments_provider_txn_id'), 'payments', ['provider_txn_id'])


def downgrade() -> None:
    op.drop_constraint(op.f('uq_payments_provider_txn_id'), 'payments', type_='unique')
    op.drop_column('payments', 'provider_txn_id')
    op.drop_table('lesson_proofs')
    op.drop_index(op.f('ix_telemetry_pings_reservation_id_recorded_at'), table_name='telemetry_pings')
    op.drop_table('telemetry_pings')
    op.drop_index(op.f('ix_readiness_scores_enrollment_id_computed_at'), table_name='readiness_scores')
    op.drop_table('readiness_scores')
    op.drop_index(op.f('ix_payment_links_enrollment_id'), table_name='payment_links')
    op.drop_table('payment_links')
    op.drop_index(op.f('ix_impact_alerts_vehicle_id'), table_name='impact_alerts')
    op.drop_table('impact_alerts')
    op.drop_index(op.f('ix_driving_passports_enrollment_id'), table_name='driving_passports')
    op.drop_table('driving_passports')
    op.drop_table('course_sign_offs')
    op.drop_table('readiness_weights')

    # Dropping a table leaves its enum types behind.
    op.execute("DROP TYPE proof_phase, readiness_flag, payment_provider, impact_outcome")
