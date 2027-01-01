"""Add moderated whole-file community contribution batches.

Revision ID: 004_contribution_batches
Revises: 003_question_banks
Create Date: 2026-12-31
"""

from alembic import op
import sqlalchemy as sa

revision = "004_contribution_batches"
down_revision = "003_question_banks"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    if "contribution_batches" not in tables:
        op.create_table(
            "contribution_batches",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("owner", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
            sa.Column("question_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("review_note", sa.Text(), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_contribution_batches_owner", "contribution_batches", ["owner"])
        op.create_index("ix_contribution_batches_status", "contribution_batches", ["status"])
    if "question_bank_entries" in tables:
        columns = {column["name"] for column in sa.inspect(bind).get_columns("question_bank_entries")}
        if "batch_id" not in columns:
            if bind.dialect.name == "sqlite":
                # Inline REFERENCES avoids SQLAlchemy's separate ALTER CONSTRAINT
                # operation and does not require rebuilding (or reflecting) any
                # legacy tables. Existing rows remain untouched with NULL batch_id.
                op.execute(
                    "ALTER TABLE question_bank_entries ADD COLUMN batch_id VARCHAR(36) "
                    "REFERENCES contribution_batches(id)"
                )
            else:
                op.add_column(
                    "question_bank_entries",
                    sa.Column("batch_id", sa.String(length=36), sa.ForeignKey("contribution_batches.id"), nullable=True),
                )
            op.create_index("ix_question_bank_entries_batch_id", "question_bank_entries", ["batch_id"])


def downgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    if "question_bank_entries" in tables:
        columns = {column["name"] for column in sa.inspect(bind).get_columns("question_bank_entries")}
        if "batch_id" in columns:
            populated = bind.execute(sa.text("SELECT COUNT(*) FROM question_bank_entries WHERE batch_id IS NOT NULL")).scalar()
            if populated:
                raise RuntimeError("Refusing to remove populated contribution batches.")
            if bind.dialect.name == "sqlite":
                op.execute("DROP INDEX IF EXISTS ix_question_bank_entries_batch_id")
                # Resolve no foreign keys during reflection: legacy databases
                # may not have every referenced table when downgrading.
                with op.batch_alter_table(
                    "question_bank_entries", recreate="always",
                    reflect_kwargs={"resolve_fks": False},
                ) as batch:
                    batch.drop_column("batch_id")
            else:
                op.drop_index("ix_question_bank_entries_batch_id", table_name="question_bank_entries")
                op.drop_column("question_bank_entries", "batch_id")
    if "contribution_batches" in tables:
        populated = bind.execute(sa.text("SELECT COUNT(*) FROM contribution_batches")).scalar()
        if populated:
            raise RuntimeError("Refusing to remove populated contribution batches.")
        op.drop_table("contribution_batches")
