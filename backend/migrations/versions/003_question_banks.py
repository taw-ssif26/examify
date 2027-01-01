"""Add public practice questions and moderated community contributions.

Revision ID: 003_question_banks
Revises: 002_flexible_exams
Create Date: 2027-01-01
"""

from alembic import op
import sqlalchemy as sa

revision = "003_question_banks"
down_revision = "002_flexible_exams"
branch_labels = None
depends_on = None


def upgrade():
    if "question_bank_entries" in sa.inspect(op.get_bind()).get_table_names():
        return
    op.create_table(
        "question_bank_entries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("exam", sa.String(length=160), nullable=False),
        sa.Column("year", sa.Integer(), nullable=True),
        sa.Column("subject", sa.String(length=120), nullable=False, server_default="General"),
        sa.Column("topic", sa.String(length=160), nullable=False, server_default="General"),
        sa.Column("sub_topic", sa.String(length=300), nullable=True),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("options", sa.JSON(), nullable=False),
        sa.Column("answer", sa.String(length=500), nullable=False, server_default=""),
        sa.Column("explanation", sa.Text(), nullable=False, server_default=""),
        sa.Column("reference", sa.String(length=300), nullable=True),
        sa.Column("question_kind", sa.String(length=60), nullable=False, server_default="mcq"),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("source", sa.String(length=100), nullable=False, server_default="community"),
        sa.Column("source_row", sa.Integer(), nullable=True),
        sa.Column("contributor", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("source", "source_row", name="uq_question_bank_source_row"),
    )
    op.create_index("ix_question_bank_entries_exam", "question_bank_entries", ["exam"])
    op.create_index("ix_question_bank_entries_year", "question_bank_entries", ["year"])
    op.create_index("ix_question_bank_entries_subject", "question_bank_entries", ["subject"])
    op.create_index("ix_question_bank_entries_topic", "question_bank_entries", ["topic"])
    op.create_index("ix_question_bank_entries_status", "question_bank_entries", ["status"])


def downgrade():
    bind = op.get_bind()
    if "question_bank_entries" not in sa.inspect(bind).get_table_names():
        return
    populated = bind.execute(sa.text("SELECT COUNT(*) FROM question_bank_entries")).scalar()
    if populated:
        raise RuntimeError("Refusing destructive downgrade for populated question_bank_entries table")
    op.drop_table("question_bank_entries")
