"""Phase 7 internal notification centre and waitlist.

Revision ID: 0007
Revises: 0006
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0007"
down_revision: Union[str, None] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "internal_notifications",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("audience_role", sa.String(length=20), nullable=True),
        sa.Column("audience_user_id", sa.Uuid(), nullable=True),
        sa.Column("learner_id", sa.Uuid(), nullable=True),
        sa.Column("category", sa.String(length=50), nullable=False),
        sa.Column("severity", sa.Enum("INFO", "WARNING", "CRITICAL", name="notification_severity"), server_default="INFO", nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("entity_type", sa.String(length=100), nullable=True),
        sa.Column("entity_id", sa.Uuid(), nullable=True),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("acknowledged_at IS NULL OR read_at IS NOT NULL", name="ck_internal_notifications_notification_ack_requires_read"),
        sa.ForeignKeyConstraint(["audience_user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["learner_id"], ["learners.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_internal_notifications_role_unread", "internal_notifications", ["audience_role", "read_at"])

    op.create_table(
        "waitlist_entries",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("learner_id", sa.Uuid(), nullable=False),
        sa.Column("enrollment_id", sa.Uuid(), nullable=True),
        sa.Column("desired_start_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("desired_end_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("vehicle_type", sa.Enum("CAR", "SCOOTER", name="vehicle_type", create_type=False), nullable=True),
        sa.Column("vehicle_id", sa.Uuid(), nullable=True),
        sa.Column("instructor_id", sa.Uuid(), nullable=True),
        sa.Column("communication_consent", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("priority", sa.Integer(), server_default="0", nullable=False),
        sa.Column("status", sa.Enum("ACTIVE", "OFFERED", "BOOKED", "CANCELLED", "EXPIRED", name="waitlist_status"), server_default="ACTIVE", nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("desired_end_at > desired_start_at", name="ck_waitlist_entries_waitlist_valid_window"),
        sa.CheckConstraint("priority >= 0", name="ck_waitlist_entries_waitlist_priority_non_negative"),
        sa.ForeignKeyConstraint(["enrollment_id"], ["enrollments.id"]),
        sa.ForeignKeyConstraint(["instructor_id"], ["instructors.id"]),
        sa.ForeignKeyConstraint(["learner_id"], ["learners.id"]),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_waitlist_entries_learner_id", "waitlist_entries", ["learner_id"])
    op.create_index("ix_waitlist_entries_active", "waitlist_entries", ["desired_start_at", "priority"])

    op.create_table(
        "waitlist_offers",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("entry_id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column("instructor_id", sa.Uuid(), nullable=False),
        sa.Column("reservation_id", sa.Uuid(), nullable=True),
        sa.Column("offered_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.Enum("OFFERED", "ACCEPTED", "EXPIRED", "CANCELLED", name="waitlist_offer_status"), server_default="OFFERED", nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("expires_at > offered_at", name="ck_waitlist_offers_waitlist_offer_validity"),
        sa.ForeignKeyConstraint(["entry_id"], ["waitlist_entries.id"]),
        sa.ForeignKeyConstraint(["instructor_id"], ["instructors.id"]),
        sa.ForeignKeyConstraint(["reservation_id"], ["reservations.id"]),
        sa.ForeignKeyConstraint(["vehicle_id"], ["vehicles.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_waitlist_offers_entry_status", "waitlist_offers", ["entry_id", "status"])


def downgrade() -> None:
    op.drop_index("ix_waitlist_offers_entry_status", table_name="waitlist_offers")
    op.drop_table("waitlist_offers")
    op.drop_index("ix_waitlist_entries_active", table_name="waitlist_entries")
    op.drop_index("ix_waitlist_entries_learner_id", table_name="waitlist_entries")
    op.drop_table("waitlist_entries")
    op.drop_index("ix_internal_notifications_role_unread", table_name="internal_notifications")
    op.drop_table("internal_notifications")
    op.execute("DROP TYPE waitlist_offer_status")
    op.execute("DROP TYPE waitlist_status")
    op.execute("DROP TYPE notification_severity")
