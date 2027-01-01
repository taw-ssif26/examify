"""Add the production schema without discarding existing EKJAM data.

Revision ID: 001_production_schema
Revises:
Create Date: 2026-12-31
"""

from alembic import op
import sqlalchemy as sa

from main import Base

revision = "001_production_schema"
down_revision = None
branch_labels = None
depends_on = None

NEW_TABLES = {
    "oauth_accounts", "password_resets", "rate_limits", "stored_objects",
    "competition_registrations",
}

# Only columns introduced by this revision need server defaults when adding
# them to an existing populated table.
DEFAULTS = {
    "users": {"verified": "false", "session": "0"},
    "user_roles": {"role": "'student'", "updated_at": "current_timestamp"},
    "admin_audit": {"details": "'{}'", "created_at": "current_timestamp"},
    "profiles": {
        "bio": "''", "created_at": "current_timestamp",
        "public_visible": "false", "show_institute": "true", "show_class": "true", "show_bio": "true",
    },
    "collections": {
        "visibility": "'private'", "subject": "'General'", "description": "''",
        "difficulty": "'Intermediate'", "duration_minutes": "0", "is_template": "false",
        "published": "false", "is_competition": "false", "exam_config": "'{}'",
        "created_at": "current_timestamp", "updated_at": "current_timestamp",
    },
    "attempts": {"answers": "'{}'", "started_at": "current_timestamp", "exam_config": "'{}'", "progress": "'{}'"},
    "site_settings": {
        "registration_enabled": "true", "maintenance_mode": "false", "leaderboard_enabled": "true",
        "public_profiles_enabled": "false", "site_name": "'EKJAM'", "updated_at": "current_timestamp",
    },
}


def boolean_default(value, dialect):
    if dialect.name == "postgresql":
        return sa.text("TRUE" if value == "true" else "FALSE")
    return sa.text("1" if value == "true" else "0")


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())
    existing_columns = {
        table: {column["name"] for column in inspector.get_columns(table)}
        for table in existing_tables
    }

    # This creates missing tables on fresh databases and leaves existing tables
    # untouched. Missing columns on legacy tables are handled explicitly below.
    Base.metadata.create_all(bind=bind)

    for table in Base.metadata.tables.values():
        if table.name not in existing_tables:
            continue
        for column in table.columns:
            if column.name in existing_columns[table.name]:
                continue
            # The batch relationship is introduced by revision 004. Older
            # databases must reach that revision without this migration trying
            # to add its foreign key through SQLite's unsupported ALTER path.
            if table.name == "question_bank_entries" and column.name == "batch_id":
                continue
            default = DEFAULTS.get(table.name, {}).get(column.name)
            if column.primary_key:
                raise RuntimeError(f"Cannot safely add primary key {table.name}.{column.name} to an existing table")
            if default is None and not column.nullable:
                raise RuntimeError(
                    f"Cannot safely add non-nullable column {table.name}.{column.name} "
                    "without a defined backfill; migrate this legacy schema manually"
                )
            kwargs = {"nullable": column.nullable}
            sqlite_timestamp_backfill = default == "current_timestamp" and bind.dialect.name == "sqlite"
            if sqlite_timestamp_backfill:
                # SQLite rejects non-constant defaults on ADD COLUMN. Add a
                # nullable column, backfill existing rows, and let the ORM
                # supply timestamps for subsequent inserts.
                kwargs["nullable"] = True
            elif default is not None:
                if default in {"true", "false"}:
                    kwargs["server_default"] = boolean_default(default, bind.dialect)
                elif default == "current_timestamp":
                    kwargs["server_default"] = sa.func.current_timestamp()
                else:
                    kwargs["server_default"] = sa.text(default)
            op.add_column(table.name, sa.Column(column.name, column.type, **kwargs))
            if default is not None:
                # Constant defaults backfill automatically on some dialects;
                # this explicit update also covers nullable/legacy rows and
                # keeps the upgrade deterministic across SQLite and Neon.
                sql_default = default
                if default in {"true", "false"}:
                    sql_default = ("1" if default == "true" else "0") if bind.dialect.name == "sqlite" else ("TRUE" if default == "true" else "FALSE")
                op.execute(f"UPDATE {table.name} SET {column.name} = {sql_default} WHERE {column.name} IS NULL")

    # Add the new attempt index when upgrading a pre-production database.
    indexes = {index["name"] for index in sa.inspect(bind).get_indexes("attempts")}
    if "ix_attempts_collection_id" not in indexes:
        op.create_index("ix_attempts_collection_id", "attempts", ["collection_id"])


def downgrade():
    # A downgrade can destroy rows in newly added tables or remove columns from
    # populated legacy tables. Refuse that operation before issuing any DDL;
    # operators should restore from a backup instead of silently losing data.
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    populated = []
    for table in ("competition_registrations", "stored_objects", "rate_limits", "password_resets", "oauth_accounts", "attempts", "site_settings", "collections", "profiles"):
        if table in tables and bind.execute(sa.text(f"SELECT COUNT(*) FROM {table}")).scalar():
            populated.append(table)
    if populated:
        raise RuntimeError(
            "Refusing destructive downgrade for populated tables: " + ", ".join(populated)
            + ". Restore from a backup or keep this revision."
        )

    for table in ("competition_registrations", "stored_objects", "rate_limits", "password_resets", "oauth_accounts"):
        if table in tables:
            op.drop_table(table)
    if "attempts" in tables:
        attempt_indexes = {index["name"] for index in sa.inspect(bind).get_indexes("attempts")}
        if "ix_attempts_collection_id" in attempt_indexes:
            op.drop_index("ix_attempts_collection_id", table_name="attempts")
    for table, columns in (
        ("attempts", ["collection_id", "completed_at", "duration_seconds", "started_at", "exam_config", "progress"]),
        ("site_settings", ["maintenance_mode", "leaderboard_enabled", "public_profiles_enabled", "support_email", "site_name"]),
        ("collections", ["visibility", "subject", "description", "difficulty", "duration_minutes", "exam_config", "is_template", "published", "is_competition", "starts_at", "ends_at", "created_at", "updated_at"]),
        ("profiles", ["public_visible", "show_institute", "show_class", "show_bio"]),
    ):
        existing = {column["name"] for column in sa.inspect(bind).get_columns(table)}
        if bind.dialect.name == "sqlite":
            # SQLite cannot drop a column referenced by a foreign key directly.
            # Batch recreation is safe here because populated tables were
            # rejected above; PostgreSQL can drop the columns directly.
            with op.batch_alter_table(table, recreate="always") as batch:
                for column in columns:
                    if column in existing:
                        batch.drop_column(column)
        else:
            for column in columns:
                if column in existing:
                    op.drop_column(table, column)
