"""Add snapshotted flexible-exam configuration and progress.

Revision ID: 002_flexible_exams
Revises: 001_production_schema
Create Date: 2026-12-31
"""

from alembic import op
import sqlalchemy as sa

revision = "002_flexible_exams"
down_revision = "001_production_schema"
branch_labels = None
depends_on = None

COLUMNS = {
    "collections": ("exam_config",),
    "attempts": ("exam_config", "progress"),
}


def upgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    for table, columns in COLUMNS.items():
        if table not in tables:
            continue
        existing = {column["name"] for column in sa.inspect(bind).get_columns(table)}
        for column in columns:
            if column in existing:
                continue
            # The default is also the backfill for existing rows. JSON is used
            # instead of several sparse columns so new settings remain easy to
            # add without changing the exam/attempt data model again.
            op.add_column(
                table,
                sa.Column(
                    column,
                    sa.JSON(),
                    nullable=False,
                    server_default=sa.text("'{}'"),
                ),
            )


def downgrade():
    bind = op.get_bind()
    tables = set(sa.inspect(bind).get_table_names())
    populated = []
    for table in COLUMNS:
        if table in tables and bind.execute(sa.text(f"SELECT COUNT(*) FROM {table}")).scalar():
            populated.append(table)
    if populated:
        raise RuntimeError(
            "Refusing destructive downgrade for populated tables: "
            + ", ".join(populated)
            + ". Restore from a backup or keep this revision."
        )
    for table, columns in COLUMNS.items():
        if table not in tables:
            continue
        existing = {column["name"] for column in sa.inspect(bind).get_columns(table)}
        for column in reversed(columns):
            if column in existing:
                op.drop_column(table, column)
