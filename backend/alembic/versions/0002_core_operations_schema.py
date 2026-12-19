"""core operations schema

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-19 11:09:52.489152

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = '0002'
down_revision: Union[str, None] = '0001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Created by 0001.
vehicle_type = postgresql.ENUM('CAR', 'SCOOTER', name='vehicle_type', create_type=False)
# Used by two tables, so it is created once here instead of by create_table.
session_status = postgresql.ENUM('BOOKED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW', name='session_status', create_type=False)


def upgrade() -> None:
    session_status.create(op.get_bind())
    # First, because the foreign key on lessons needs it.
    op.create_unique_constraint(op.f('uq_enrollments_id_learner_id'), 'enrollments', ['id', 'learner_id'])

    op.create_table('simulators',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('name', sa.String(length=50), nullable=False),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_simulators')),
    sa.UniqueConstraint('name', name=op.f('uq_simulators_name'))
    )
    op.create_table('vehicles',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('name', sa.String(length=50), nullable=False),
    sa.Column('registration_number', sa.String(length=20), nullable=False),
    sa.Column('vehicle_type', vehicle_type, nullable=False),
    sa.Column('model', sa.String(length=100), nullable=False),
    sa.Column('is_dual_control', sa.Boolean(), nullable=False),
    sa.Column('status', sa.Enum('ACTIVE', 'MAINTENANCE', 'RETIRED', name='vehicle_status'), server_default='ACTIVE', nullable=False),
    sa.Column('insurance_due_date', sa.Date(), nullable=True),
    sa.Column('puc_due_date', sa.Date(), nullable=True),
    sa.Column('service_due_date', sa.Date(), nullable=True),
    sa.Column('odometer_km', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('odometer_km >= 0', name=op.f('ck_vehicles_odometer_non_negative')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_vehicles')),
    sa.UniqueConstraint('name', name=op.f('uq_vehicles_name')),
    sa.UniqueConstraint('registration_number', name=op.f('uq_vehicles_registration_number'))
    )
    op.create_table('fuel_logs',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('vehicle_id', sa.Uuid(), nullable=False),
    sa.Column('filled_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('litres', sa.Numeric(precision=6, scale=2), nullable=False),
    sa.Column('cost', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('odometer_km', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('litres > 0 AND cost >= 0 AND odometer_km >= 0', name=op.f('ck_fuel_logs_amounts')),
    sa.ForeignKeyConstraint(['vehicle_id'], ['vehicles.id'], name=op.f('fk_fuel_logs_vehicle_id_vehicles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_fuel_logs'))
    )
    op.create_index(op.f('ix_fuel_logs_vehicle_id'), 'fuel_logs', ['vehicle_id'], unique=False)
    op.create_table('instructors',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('gender', sa.Enum('FEMALE', 'MALE', 'OTHER', name='gender'), nullable=False),
    sa.Column('hourly_rate', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('shift_type', sa.Enum('MORNING', 'EVENING', 'SPLIT', name='shift_type'), nullable=False),
    sa.Column('weekly_off_days', sa.ARRAY(sa.SmallInteger()), server_default=sa.text("'{}'"), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('hourly_rate >= 0', name=op.f('ck_instructors_money')),
    sa.CheckConstraint('weekly_off_days <@ ARRAY[1,2,3,4,5,6,7]::smallint[]', name=op.f('ck_instructors_off_days_are_iso_weekdays')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_instructors_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_instructors')),
    sa.UniqueConstraint('user_id', name=op.f('uq_instructors_user_id'))
    )
    op.create_table('payroll_runs',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('period_start', sa.Date(), nullable=False),
    sa.Column('period_end', sa.Date(), nullable=False),
    sa.Column('status', sa.Enum('DRAFT', 'APPROVED', 'PAID', name='payroll_status'), server_default='DRAFT', nullable=False),
    sa.Column('approved_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('approved_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("(status = 'DRAFT') = (approved_at IS NULL) AND (approved_at IS NULL) = (approved_by_user_id IS NULL)", name=op.f('ck_payroll_runs_approval_recorded')),
    sa.CheckConstraint('period_end >= period_start', name=op.f('ck_payroll_runs_period_in_order')),
    sa.ForeignKeyConstraint(['approved_by_user_id'], ['users.id'], name=op.f('fk_payroll_runs_approved_by_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_payroll_runs')),
    sa.UniqueConstraint('period_start', 'period_end', name=op.f('uq_payroll_runs_period_start_period_end'))
    )
    op.create_table('mock_test_attempts',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('correct_answers', sa.Integer(), nullable=False),
    sa.Column('total_questions', sa.Integer(), nullable=False),
    sa.Column('passed', sa.Boolean(), nullable=False),
    sa.Column('attempted_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('total_questions > 0 AND correct_answers BETWEEN 0 AND total_questions', name=op.f('ck_mock_test_attempts_score_in_range')),
    sa.ForeignKeyConstraint(['learner_id'], ['learners.id'], name=op.f('fk_mock_test_attempts_learner_id_learners')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_mock_test_attempts'))
    )
    op.create_index(op.f('ix_mock_test_attempts_learner_id'), 'mock_test_attempts', ['learner_id'], unique=False)
    op.create_table('notifications',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=True),
    sa.Column('learner_id', sa.Uuid(), nullable=True),
    sa.Column('outbox_event_id', sa.Uuid(), nullable=True),
    sa.Column('channel', sa.Enum('WHATSAPP', 'EMAIL', name='notification_channel'), nullable=False),
    sa.Column('destination', sa.String(length=320), nullable=False),
    sa.Column('body', sa.Text(), nullable=False),
    sa.Column('idempotency_key', sa.String(length=255), nullable=False),
    sa.Column('status', sa.Enum('PENDING', 'SENT', 'DELIVERED', 'FAILED', name='notification_status'), server_default='PENDING', nullable=False),
    sa.Column('last_error', sa.Text(), nullable=True),
    sa.Column('sent_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('num_nonnulls(user_id, learner_id) = 1', name=op.f('ck_notifications_one_recipient')),
    sa.ForeignKeyConstraint(['learner_id'], ['learners.id'], name=op.f('fk_notifications_learner_id_learners')),
    sa.ForeignKeyConstraint(['outbox_event_id'], ['outbox_events.id'], name=op.f('fk_notifications_outbox_event_id_outbox_events')),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_notifications_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_notifications')),
    sa.UniqueConstraint('idempotency_key', name=op.f('uq_notifications_idempotency_key'))
    )
    op.create_index(op.f('ix_notifications_learner_id'), 'notifications', ['learner_id'], unique=False)
    op.create_index(op.f('ix_notifications_status_created_at'), 'notifications', ['status', 'created_at'], unique=False)
    op.create_index(op.f('ix_notifications_user_id'), 'notifications', ['user_id'], unique=False)
    op.create_table('reservations',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('reservation_type', sa.Enum('LESSON', 'SIMULATOR', 'RTO_DUTY', 'MAINTENANCE', 'INSTRUCTOR_OFF', name='reservation_type'), nullable=False),
    sa.Column('vehicle_id', sa.Uuid(), nullable=True),
    sa.Column('instructor_id', sa.Uuid(), nullable=True),
    sa.Column('simulator_id', sa.Uuid(), nullable=True),
    sa.Column('start_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('end_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('travel_buffer_min', sa.Integer(), server_default=sa.text('0'), nullable=False),
    sa.Column('occupied_range', postgresql.TSTZRANGE(), sa.Computed("tstzrange(start_at, (end_at AT TIME ZONE 'UTC' + travel_buffer_min * interval '1 minute') AT TIME ZONE 'UTC')", persisted=True), nullable=False),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    postgresql.ExcludeConstraint((sa.column('instructor_id'), '='), (sa.column('occupied_range'), '&&'), where=sa.text('is_active'), using='gist', name='ex_reservations_instructor_id_overlap'),
    postgresql.ExcludeConstraint((sa.column('simulator_id'), '='), (sa.column('occupied_range'), '&&'), where=sa.text('is_active'), using='gist', name='ex_reservations_simulator_id_overlap'),
    postgresql.ExcludeConstraint((sa.column('vehicle_id'), '='), (sa.column('occupied_range'), '&&'), where=sa.text('is_active'), using='gist', name='ex_reservations_vehicle_id_overlap'),
    sa.CheckConstraint("CASE reservation_type WHEN 'SIMULATOR' THEN simulator_id IS NOT NULL AND vehicle_id IS NULL WHEN 'MAINTENANCE' THEN instructor_id IS NULL AND num_nonnulls(vehicle_id, simulator_id) = 1 WHEN 'INSTRUCTOR_OFF' THEN instructor_id IS NOT NULL AND num_nonnulls(vehicle_id, simulator_id) = 0 ELSE num_nonnulls(vehicle_id, instructor_id) = 2 AND simulator_id IS NULL END", name=op.f('ck_reservations_resources_match_type')),
    sa.CheckConstraint('end_at > start_at', name=op.f('ck_reservations_ends_after_start')),
    sa.CheckConstraint('travel_buffer_min >= 0', name=op.f('ck_reservations_buffer_non_negative')),
    sa.ForeignKeyConstraint(['instructor_id'], ['instructors.id'], name=op.f('fk_reservations_instructor_id_instructors')),
    sa.ForeignKeyConstraint(['simulator_id'], ['simulators.id'], name=op.f('fk_reservations_simulator_id_simulators')),
    sa.ForeignKeyConstraint(['vehicle_id'], ['vehicles.id'], name=op.f('fk_reservations_vehicle_id_vehicles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_reservations'))
    )
    op.create_index(op.f('ix_reservations_start_at'), 'reservations', ['start_at'], unique=False)
    op.create_table('breakdown_incidents',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('vehicle_id', sa.Uuid(), nullable=False),
    sa.Column('reservation_id', sa.Uuid(), nullable=True),
    sa.Column('reported_by_user_id', sa.Uuid(), nullable=False),
    sa.Column('replacement_vehicle_id', sa.Uuid(), nullable=True),
    sa.Column('occurred_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('location', sa.String(length=500), nullable=True),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('resolved_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('replacement_vehicle_id <> vehicle_id', name=op.f('ck_breakdown_incidents_replacement_is_another')),
    sa.CheckConstraint('resolved_at >= occurred_at', name=op.f('ck_breakdown_incidents_resolved_after_start')),
    sa.ForeignKeyConstraint(['replacement_vehicle_id'], ['vehicles.id'], name=op.f('fk_breakdown_incidents_replacement_vehicle_id_vehicles')),
    sa.ForeignKeyConstraint(['reported_by_user_id'], ['users.id'], name=op.f('fk_breakdown_incidents_reported_by_user_id_users')),
    sa.ForeignKeyConstraint(['reservation_id'], ['reservations.id'], name=op.f('fk_breakdown_incidents_reservation_id_reservations')),
    sa.ForeignKeyConstraint(['vehicle_id'], ['vehicles.id'], name=op.f('fk_breakdown_incidents_vehicle_id_vehicles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_breakdown_incidents'))
    )
    op.create_index(op.f('ix_breakdown_incidents_vehicle_id'), 'breakdown_incidents', ['vehicle_id'], unique=False)
    op.create_table('instructor_time_entries',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('instructor_id', sa.Uuid(), nullable=False),
    sa.Column('reservation_id', sa.Uuid(), nullable=True),
    sa.Column('payroll_run_id', sa.Uuid(), nullable=True),
    sa.Column('started_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('ended_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('hourly_rate', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('ended_at > started_at', name=op.f('ck_instructor_time_entries_ends_after_start')),
    sa.CheckConstraint('hourly_rate >= 0', name=op.f('ck_instructor_time_entries_money')),
    sa.ForeignKeyConstraint(['instructor_id'], ['instructors.id'], name=op.f('fk_instructor_time_entries_instructor_id_instructors')),
    sa.ForeignKeyConstraint(['payroll_run_id'], ['payroll_runs.id'], name=op.f('fk_instructor_time_entries_payroll_run_id_payroll_runs')),
    sa.ForeignKeyConstraint(['reservation_id'], ['reservations.id'], name=op.f('fk_instructor_time_entries_reservation_id_reservations')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_instructor_time_entries'))
    )
    op.create_index(op.f('ix_instructor_time_entries_instructor_id'), 'instructor_time_entries', ['instructor_id'], unique=False)
    op.create_index(op.f('ix_instructor_time_entries_payroll_run_id'), 'instructor_time_entries', ['payroll_run_id'], unique=False)
    op.create_table('invoices',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('enrollment_id', sa.Uuid(), nullable=False),
    sa.Column('invoice_number', sa.String(length=50), nullable=False),
    sa.Column('school_fee_amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('gst_amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('govt_licence_fee_amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('issued_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('school_fee_amount >= 0 AND gst_amount >= 0 AND govt_licence_fee_amount >= 0', name=op.f('ck_invoices_money')),
    sa.ForeignKeyConstraint(['enrollment_id'], ['enrollments.id'], name=op.f('fk_invoices_enrollment_id_enrollments')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_invoices')),
    sa.UniqueConstraint('invoice_number', name=op.f('uq_invoices_invoice_number'))
    )
    op.create_index(op.f('ix_invoices_enrollment_id'), 'invoices', ['enrollment_id'], unique=False)
    op.create_table('lessons',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('reservation_id', sa.Uuid(), nullable=False),
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('enrollment_id', sa.Uuid(), nullable=True),
    sa.Column('lesson_type', sa.Enum('TRIAL', 'COURSE', 'EXTRA', 'REFRESHER', name='lesson_type'), nullable=False),
    sa.Column('status', session_status, server_default='BOOKED', nullable=False),
    sa.Column('cancelled_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('cancelled_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('cancellation_reason', sa.Text(), nullable=True),
    sa.Column('quota_deducted', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("(status = 'CANCELLED') = (cancelled_at IS NOT NULL)", name=op.f('ck_lessons_cancellation_recorded')),
    sa.CheckConstraint("lesson_type = 'TRIAL' OR enrollment_id IS NOT NULL", name=op.f('ck_lessons_only_trial_without_enrollment')),
    sa.ForeignKeyConstraint(['cancelled_by_user_id'], ['users.id'], name=op.f('fk_lessons_cancelled_by_user_id_users')),
    sa.ForeignKeyConstraint(['enrollment_id', 'learner_id'], ['enrollments.id', 'enrollments.learner_id'], name=op.f('fk_lessons_enrollment_id_learner_id_enrollments')),
    sa.ForeignKeyConstraint(['learner_id'], ['learners.id'], name=op.f('fk_lessons_learner_id_learners')),
    sa.ForeignKeyConstraint(['reservation_id'], ['reservations.id'], name=op.f('fk_lessons_reservation_id_reservations')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_lessons')),
    sa.UniqueConstraint('reservation_id', name=op.f('uq_lessons_reservation_id'))
    )
    op.create_index(op.f('ix_lessons_enrollment_id'), 'lessons', ['enrollment_id'], unique=False)
    op.create_index(op.f('ix_lessons_learner_id'), 'lessons', ['learner_id'], unique=False)
    op.create_table('payments',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('enrollment_id', sa.Uuid(), nullable=False),
    sa.Column('amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('method', sa.Enum('CASH', 'CARD', 'UPI', name='payment_method'), nullable=False),
    sa.Column('reference', sa.String(length=255), nullable=True),
    sa.Column('idempotency_key', sa.String(length=255), nullable=False),
    sa.Column('received_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('paid_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('amount > 0', name=op.f('ck_payments_money')),
    sa.ForeignKeyConstraint(['enrollment_id'], ['enrollments.id'], name=op.f('fk_payments_enrollment_id_enrollments')),
    sa.ForeignKeyConstraint(['received_by_user_id'], ['users.id'], name=op.f('fk_payments_received_by_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_payments')),
    sa.UniqueConstraint('idempotency_key', name=op.f('uq_payments_idempotency_key'))
    )
    op.create_index(op.f('ix_payments_enrollment_id'), 'payments', ['enrollment_id'], unique=False)
    op.create_table('rto_cases',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('enrollment_id', sa.Uuid(), nullable=False),
    sa.Column('status', sa.Enum('DOCUMENTS_PENDING', 'WAITING', 'ELIGIBLE', 'TEST_BOOKED', 'PASSED', 'FAILED', 'EXPIRED', name='rto_status'), server_default='DOCUMENTS_PENDING', nullable=False),
    sa.Column('ll_issue_date', sa.Date(), nullable=True),
    sa.Column('ll_eligibility_date', sa.Date(), nullable=True),
    sa.Column('ll_expiry_date', sa.Date(), nullable=True),
    sa.Column('ll_verified_by', sa.Uuid(), nullable=True),
    sa.Column('rto_duty_reservation_id', sa.Uuid(), nullable=True),
    sa.Column('assigned_practice_vehicle_id', sa.Uuid(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status <> 'TEST_BOOKED' OR num_nonnulls(rto_duty_reservation_id, assigned_practice_vehicle_id) = 2", name=op.f('ck_rto_cases_test_has_slot_and_car')),
    sa.CheckConstraint("status = 'DOCUMENTS_PENDING' OR ll_issue_date IS NOT NULL", name=op.f('ck_rto_cases_ll_issued')),
    sa.CheckConstraint('ll_issue_date < ll_eligibility_date AND ll_eligibility_date < ll_expiry_date', name=op.f('ck_rto_cases_ll_dates_in_order')),
    sa.CheckConstraint('num_nonnulls(ll_issue_date, ll_eligibility_date, ll_expiry_date) IN (0, 3)', name=op.f('ck_rto_cases_ll_dates_together')),
    sa.ForeignKeyConstraint(['assigned_practice_vehicle_id'], ['vehicles.id'], name=op.f('fk_rto_cases_assigned_practice_vehicle_id_vehicles')),
    sa.ForeignKeyConstraint(['enrollment_id'], ['enrollments.id'], name=op.f('fk_rto_cases_enrollment_id_enrollments')),
    sa.ForeignKeyConstraint(['ll_verified_by'], ['users.id'], name=op.f('fk_rto_cases_ll_verified_by_users')),
    sa.ForeignKeyConstraint(['rto_duty_reservation_id'], ['reservations.id'], name=op.f('fk_rto_cases_rto_duty_reservation_id_reservations')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_rto_cases')),
    sa.UniqueConstraint('enrollment_id', name=op.f('uq_rto_cases_enrollment_id'))
    )
    op.create_index(op.f('ix_rto_cases_ll_expiry_date'), 'rto_cases', ['ll_expiry_date'], unique=False)
    op.create_index(op.f('ix_rto_cases_rto_duty_reservation_id'), 'rto_cases', ['rto_duty_reservation_id'], unique=False)
    op.create_table('simulator_sessions',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('reservation_id', sa.Uuid(), nullable=False),
    sa.Column('enrollment_id', sa.Uuid(), nullable=False),
    sa.Column('status', session_status, server_default='BOOKED', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['enrollment_id'], ['enrollments.id'], name=op.f('fk_simulator_sessions_enrollment_id_enrollments')),
    sa.ForeignKeyConstraint(['reservation_id'], ['reservations.id'], name=op.f('fk_simulator_sessions_reservation_id_reservations')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_simulator_sessions')),
    sa.UniqueConstraint('reservation_id', name=op.f('uq_simulator_sessions_reservation_id'))
    )
    op.create_index(op.f('ix_simulator_sessions_enrollment_id'), 'simulator_sessions', ['enrollment_id'], unique=False)
    op.create_table('traffic_fines',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('vehicle_id', sa.Uuid(), nullable=False),
    sa.Column('challan_number', sa.String(length=50), nullable=False),
    sa.Column('violation_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('reservation_id', sa.Uuid(), nullable=True),
    sa.Column('instructor_id', sa.Uuid(), nullable=True),
    sa.Column('paid_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('amount >= 0', name=op.f('ck_traffic_fines_money')),
    sa.ForeignKeyConstraint(['instructor_id'], ['instructors.id'], name=op.f('fk_traffic_fines_instructor_id_instructors')),
    sa.ForeignKeyConstraint(['reservation_id'], ['reservations.id'], name=op.f('fk_traffic_fines_reservation_id_reservations')),
    sa.ForeignKeyConstraint(['vehicle_id'], ['vehicles.id'], name=op.f('fk_traffic_fines_vehicle_id_vehicles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_traffic_fines')),
    sa.UniqueConstraint('challan_number', name=op.f('uq_traffic_fines_challan_number'))
    )
    op.create_index(op.f('ix_traffic_fines_instructor_id'), 'traffic_fines', ['instructor_id'], unique=False)
    op.create_index(op.f('ix_traffic_fines_vehicle_id'), 'traffic_fines', ['vehicle_id'], unique=False)
    op.create_table('vehicle_maintenance_logs',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('vehicle_id', sa.Uuid(), nullable=False),
    sa.Column('reservation_id', sa.Uuid(), nullable=True),
    sa.Column('service_date', sa.Date(), nullable=False),
    sa.Column('description', sa.Text(), nullable=False),
    sa.Column('odometer_km', sa.Integer(), nullable=False),
    sa.Column('cost', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('cost >= 0 AND odometer_km >= 0', name=op.f('ck_vehicle_maintenance_logs_non_negative')),
    sa.ForeignKeyConstraint(['reservation_id'], ['reservations.id'], name=op.f('fk_vehicle_maintenance_logs_reservation_id_reservations')),
    sa.ForeignKeyConstraint(['vehicle_id'], ['vehicles.id'], name=op.f('fk_vehicle_maintenance_logs_vehicle_id_vehicles')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_vehicle_maintenance_logs'))
    )
    op.create_index(op.f('ix_vehicle_maintenance_logs_vehicle_id'), 'vehicle_maintenance_logs', ['vehicle_id'], unique=False)
    op.create_table('lesson_scorecards',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('lesson_id', sa.Uuid(), nullable=False),
    sa.Column('skill_ratings', postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'{}'::jsonb"), nullable=False),
    sa.Column('public_note', sa.Text(), nullable=True),
    sa.Column('internal_note', sa.Text(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['lesson_id'], ['lessons.id'], name=op.f('fk_lesson_scorecards_lesson_id_lessons')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_lesson_scorecards')),
    sa.UniqueConstraint('lesson_id', name=op.f('uq_lesson_scorecards_lesson_id'))
    )
    op.create_table('payment_adjustments',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('adjusts_payment_id', sa.Uuid(), nullable=False),
    sa.Column('amount', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('reason', sa.Text(), nullable=False),
    sa.Column('idempotency_key', sa.String(length=255), nullable=False),
    sa.Column('created_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('amount <> 0', name=op.f('ck_payment_adjustments_money')),
    sa.ForeignKeyConstraint(['adjusts_payment_id'], ['payments.id'], name=op.f('fk_payment_adjustments_adjusts_payment_id_payments')),
    sa.ForeignKeyConstraint(['created_by_user_id'], ['users.id'], name=op.f('fk_payment_adjustments_created_by_user_id_users')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_payment_adjustments')),
    sa.UniqueConstraint('idempotency_key', name=op.f('uq_payment_adjustments_idempotency_key'))
    )
    op.create_index(op.f('ix_payment_adjustments_adjusts_payment_id'), 'payment_adjustments', ['adjusts_payment_id'], unique=False)

    # reject_change() comes from 0001.
    for table in ('payments', 'payment_adjustments'):
        op.execute(f"""
            CREATE TRIGGER {table}_append_only
            BEFORE UPDATE OR DELETE OR TRUNCATE ON {table}
            FOR EACH STATEMENT EXECUTE FUNCTION reject_change()
        """)


def downgrade() -> None:
    op.drop_index(op.f('ix_payment_adjustments_adjusts_payment_id'), table_name='payment_adjustments')
    op.drop_table('payment_adjustments')
    op.drop_table('lesson_scorecards')
    op.drop_index(op.f('ix_vehicle_maintenance_logs_vehicle_id'), table_name='vehicle_maintenance_logs')
    op.drop_table('vehicle_maintenance_logs')
    op.drop_index(op.f('ix_traffic_fines_vehicle_id'), table_name='traffic_fines')
    op.drop_index(op.f('ix_traffic_fines_instructor_id'), table_name='traffic_fines')
    op.drop_table('traffic_fines')
    op.drop_index(op.f('ix_simulator_sessions_enrollment_id'), table_name='simulator_sessions')
    op.drop_table('simulator_sessions')
    op.drop_index(op.f('ix_rto_cases_rto_duty_reservation_id'), table_name='rto_cases')
    op.drop_index(op.f('ix_rto_cases_ll_expiry_date'), table_name='rto_cases')
    op.drop_table('rto_cases')
    op.drop_index(op.f('ix_payments_enrollment_id'), table_name='payments')
    op.drop_table('payments')
    op.drop_index(op.f('ix_lessons_learner_id'), table_name='lessons')
    op.drop_index(op.f('ix_lessons_enrollment_id'), table_name='lessons')
    op.drop_table('lessons')
    op.drop_index(op.f('ix_invoices_enrollment_id'), table_name='invoices')
    op.drop_table('invoices')
    op.drop_index(op.f('ix_instructor_time_entries_payroll_run_id'), table_name='instructor_time_entries')
    op.drop_index(op.f('ix_instructor_time_entries_instructor_id'), table_name='instructor_time_entries')
    op.drop_table('instructor_time_entries')
    op.drop_index(op.f('ix_breakdown_incidents_vehicle_id'), table_name='breakdown_incidents')
    op.drop_table('breakdown_incidents')
    op.drop_index(op.f('ix_reservations_start_at'), table_name='reservations')
    op.drop_table('reservations')
    op.drop_index(op.f('ix_notifications_user_id'), table_name='notifications')
    op.drop_index(op.f('ix_notifications_status_created_at'), table_name='notifications')
    op.drop_index(op.f('ix_notifications_learner_id'), table_name='notifications')
    op.drop_table('notifications')
    op.drop_index(op.f('ix_mock_test_attempts_learner_id'), table_name='mock_test_attempts')
    op.drop_table('mock_test_attempts')
    op.drop_table('payroll_runs')
    op.drop_table('instructors')
    op.drop_index(op.f('ix_fuel_logs_vehicle_id'), table_name='fuel_logs')
    op.drop_table('fuel_logs')
    op.drop_table('vehicles')
    op.drop_table('simulators')
    op.drop_constraint(op.f('uq_enrollments_id_learner_id'), 'enrollments', type_='unique')

    # Dropping a table leaves its enum types behind. vehicle_type belongs to 0001.
    op.execute(
        "DROP TYPE vehicle_status, gender, shift_type, payroll_status, notification_channel,"
        " notification_status, reservation_type, lesson_type, payment_method,"
        " rto_status, session_status"
    )
