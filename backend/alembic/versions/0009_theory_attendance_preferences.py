"""theory attendance preferences and billing kinds

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-19 16:32:19.774229

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = '0009'
down_revision: Union[str, None] = '0008'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# add_column does not create an enum type, so these are created by hand.
INVOICE_KIND = postgresql.ENUM('COURSE', 'EXTRA', name='invoice_kind', create_type=False)
PICKUP_MODE = postgresql.ENUM('HOME', 'SCHOOL', name='pickup_mode', create_type=False)


def upgrade() -> None:
    op.create_table('theory_exams',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('title', sa.String(length=200), nullable=False),
    sa.Column('duration_min', sa.Integer(), nullable=False),
    sa.Column('pass_percent', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('duration_min > 0 AND pass_percent BETWEEN 1 AND 100', name=op.f('ck_theory_exams_limits')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_theory_exams')),
    sa.UniqueConstraint('title', name=op.f('uq_theory_exams_title'))
    )
    op.create_table('theory_questions',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('question', sa.String(length=500), nullable=False),
    sa.Column('topic', sa.String(length=100), nullable=False),
    sa.Column('options', sa.ARRAY(sa.String(length=200)), nullable=False),
    sa.Column('correct_option', sa.Integer(), nullable=False),
    sa.Column('explanation', sa.Text(), nullable=True),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('cardinality(options) BETWEEN 2 AND 6 AND correct_option >= 0 AND correct_option < cardinality(options)', name=op.f('ck_theory_questions_answer_is_an_option')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_theory_questions')),
    sa.UniqueConstraint('question', name=op.f('uq_theory_questions_question'))
    )
    op.create_index(op.f('ix_theory_questions_topic'), 'theory_questions', ['topic'], unique=False)
    op.create_table('notification_preferences',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('lesson_reminders', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('progress_updates', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_notification_preferences_user_id_users')),
    sa.PrimaryKeyConstraint('user_id', name=op.f('pk_notification_preferences'))
    )
    op.create_table('theory_exam_questions',
    sa.Column('exam_id', sa.Uuid(), nullable=False),
    sa.Column('question_id', sa.Uuid(), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['exam_id'], ['theory_exams.id'], name=op.f('fk_theory_exam_questions_exam_id_theory_exams')),
    sa.ForeignKeyConstraint(['question_id'], ['theory_questions.id'], name=op.f('fk_theory_exam_questions_question_id_theory_questions')),
    sa.PrimaryKeyConstraint('exam_id', 'question_id', name=op.f('pk_theory_exam_questions')),
    sa.UniqueConstraint('exam_id', 'position', name=op.f('uq_theory_exam_questions_exam_id_position'))
    )
    op.create_table('signature_consents',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('document_id', sa.Uuid(), nullable=True),
    sa.Column('purpose', sa.String(length=200), nullable=False),
    sa.Column('captured_by_user_id', sa.Uuid(), nullable=False),
    sa.Column('consented_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['captured_by_user_id'], ['users.id'], name=op.f('fk_signature_consents_captured_by_user_id_users')),
    sa.ForeignKeyConstraint(['document_id'], ['learner_documents.id'], name=op.f('fk_signature_consents_document_id_learner_documents')),
    sa.ForeignKeyConstraint(['learner_id'], ['learners.id'], name=op.f('fk_signature_consents_learner_id_learners')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_signature_consents'))
    )
    op.create_index(op.f('ix_signature_consents_learner_id'), 'signature_consents', ['learner_id'], unique=False)
    op.create_table('theory_attempts',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('exam_id', sa.Uuid(), nullable=False),
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('started_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('mock_test_attempt_id', sa.Uuid(), nullable=True),
    sa.Column('answers', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=True),
    sa.CheckConstraint('(mock_test_attempt_id IS NULL) = (answers IS NULL)', name=op.f('ck_theory_attempts_answers_with_score')),
    sa.ForeignKeyConstraint(['exam_id'], ['theory_exams.id'], name=op.f('fk_theory_attempts_exam_id_theory_exams')),
    sa.ForeignKeyConstraint(['learner_id'], ['learners.id'], name=op.f('fk_theory_attempts_learner_id_learners')),
    sa.ForeignKeyConstraint(['mock_test_attempt_id'], ['mock_test_attempts.id'], name=op.f('fk_theory_attempts_mock_test_attempt_id_mock_test_attempts')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_theory_attempts')),
    sa.UniqueConstraint('mock_test_attempt_id', name=op.f('uq_theory_attempts_mock_test_attempt_id'))
    )
    op.create_index(op.f('ix_theory_attempts_learner_id'), 'theory_attempts', ['learner_id'], unique=False)
    op.create_table('training_attendance',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('session_type', sa.Enum('LESSON', 'SIMULATOR', 'THEORY_CLASS', name='attendance_type'), nullable=False),
    sa.Column('reservation_id', sa.Uuid(), nullable=True),
    sa.Column('session_date', sa.Date(), nullable=False),
    sa.Column('status', sa.Enum('PRESENT', 'ABSENT', name='attendance_status'), nullable=False),
    sa.Column('reason', sa.Text(), nullable=True),
    sa.Column('marked_by_user_id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("(session_type = 'THEORY_CLASS') = (reservation_id IS NULL)", name=op.f('ck_training_attendance_only_theory_without_reservation')),
    sa.ForeignKeyConstraint(['learner_id'], ['learners.id'], name=op.f('fk_training_attendance_learner_id_learners')),
    sa.ForeignKeyConstraint(['marked_by_user_id'], ['users.id'], name=op.f('fk_training_attendance_marked_by_user_id_users')),
    sa.ForeignKeyConstraint(['reservation_id'], ['reservations.id'], name=op.f('fk_training_attendance_reservation_id_reservations')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_training_attendance')),
    sa.UniqueConstraint('reservation_id', name=op.f('uq_training_attendance_reservation_id'))
    )
    op.create_index(op.f('ix_training_attendance_learner_id'), 'training_attendance', ['learner_id'], unique=False)
    op.create_index('uq_training_attendance_theory_day', 'training_attendance', ['learner_id', 'session_date'], unique=True, postgresql_where=sa.text('reservation_id IS NULL'))
    op.create_table('simulator_results',
    sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('simulator_session_id', sa.Uuid(), nullable=False),
    sa.Column('scores', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('feedback', sa.Text(), nullable=True),
    sa.Column('recorded_by_user_id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['recorded_by_user_id'], ['users.id'], name=op.f('fk_simulator_results_recorded_by_user_id_users')),
    sa.ForeignKeyConstraint(['simulator_session_id'], ['simulator_sessions.id'], name=op.f('fk_simulator_results_simulator_session_id_simulator_sessions')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_simulator_results')),
    sa.UniqueConstraint('simulator_session_id', name=op.f('uq_simulator_results_simulator_session_id'))
    )
    INVOICE_KIND.create(op.get_bind())
    PICKUP_MODE.create(op.get_bind())
    op.add_column('enrollments', sa.Column('includes_govt_fee', sa.Boolean(), nullable=True))
    # Every existing enrollment was sold with the government fee on top.
    op.execute("UPDATE enrollments SET includes_govt_fee = false")
    op.alter_column('enrollments', 'includes_govt_fee', nullable=False)
    op.add_column('invoices', sa.Column('kind', INVOICE_KIND, server_default='COURSE', nullable=False))
    op.add_column('learners', sa.Column('has_learner_licence', sa.Boolean(), nullable=True))
    op.add_column('lessons', sa.Column('pickup_mode', PICKUP_MODE, server_default='SCHOOL', nullable=False))
    op.add_column('lessons', sa.Column('pickup_address', sa.String(length=500), nullable=True))
    op.create_check_constraint(op.f('ck_lessons_home_pickup_has_address'), 'lessons', "(pickup_mode = 'HOME') = (pickup_address IS NOT NULL)")
    op.add_column('packages', sa.Column('includes_govt_fee', sa.Boolean(), server_default=sa.text('false'), nullable=False))


def downgrade() -> None:
    op.drop_column('packages', 'includes_govt_fee')
    op.drop_constraint(op.f('ck_lessons_home_pickup_has_address'), 'lessons', type_='check')
    op.drop_column('lessons', 'pickup_address')
    op.drop_column('lessons', 'pickup_mode')
    op.drop_column('learners', 'has_learner_licence')
    op.drop_column('invoices', 'kind')
    op.drop_column('enrollments', 'includes_govt_fee')
    op.drop_table('simulator_results')
    op.drop_index('uq_training_attendance_theory_day', table_name='training_attendance', postgresql_where=sa.text('reservation_id IS NULL'))
    op.drop_index(op.f('ix_training_attendance_learner_id'), table_name='training_attendance')
    op.drop_table('training_attendance')
    op.drop_index(op.f('ix_theory_attempts_learner_id'), table_name='theory_attempts')
    op.drop_table('theory_attempts')
    op.drop_index(op.f('ix_signature_consents_learner_id'), table_name='signature_consents')
    op.drop_table('signature_consents')
    op.drop_table('theory_exam_questions')
    op.drop_table('notification_preferences')
    op.drop_index(op.f('ix_theory_questions_topic'), table_name='theory_questions')
    op.drop_table('theory_questions')
    op.drop_table('theory_exams')
    for enum in ('invoice_kind', 'pickup_mode', 'attendance_type', 'attendance_status'):
        op.execute(f'DROP TYPE {enum}')
