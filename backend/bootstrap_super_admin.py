"""Inspect a database and manually promote an existing verified account.

Run only against the intended database. This never creates an account, never
creates or alters schema, and never accepts a role from public registration.
"""

import argparse
import os
from datetime import datetime, timezone

from sqlalchemy import create_engine, inspect, select


REQUIRED_SCHEMA = {
    "users": {"id", "email", "password", "verified", "session"},
    "user_roles": {"user_id", "role", "updated_at"},
    "profiles": {"user_id", "full_name", "class_name", "institute", "bio", "username", "avatar", "public_visible", "show_institute", "show_class", "show_bio", "created_at"},
    "collections": {"id", "owner", "title", "questions", "visibility", "subject", "description", "difficulty", "duration_minutes", "exam_config", "is_template", "published", "is_competition", "starts_at", "ends_at", "created_at", "updated_at"},
    "attempts": {"id", "owner", "collection_id", "title", "snapshot", "answers", "deadline", "result", "exam_config", "progress", "started_at", "completed_at", "duration_seconds"},
    "admin_audit": {"id", "actor", "action", "target_type", "target_id", "details", "created_at"},
    "site_settings": {"id", "registration_enabled", "maintenance_mode", "leaderboard_enabled", "public_profiles_enabled", "support_email", "site_name", "updated_at"},
    "oauth_accounts": {"id", "user_id", "provider", "provider_user_id", "email", "created_at"},
    "password_resets": {"id", "user_id", "token_hash", "expires_at", "used_at", "created_at"},
    "rate_limits": {"key", "window_start", "count", "updated_at"},
    "stored_objects": {"id", "owner", "key", "content_type", "size", "created_at"},
    "competition_registrations": {"id", "user_id", "collection_id", "created_at"},
}


def inspect_schema(engine):
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    missing_tables = sorted(set(REQUIRED_SCHEMA) - tables)
    if missing_tables:
        raise SystemExit(
            "Schema inspection failed; missing tables: " + ", ".join(missing_tables)
            + ". No tables were created. Initialize and inspect the intended schema first."
        )
    for table, required_columns in REQUIRED_SCHEMA.items():
        columns = {column["name"] for column in inspector.get_columns(table)}
        missing_columns = sorted(required_columns - columns)
        if missing_columns:
            raise SystemExit(
                f"Schema inspection failed for {table}; missing columns: "
                + ", ".join(missing_columns) + ". No schema changes were made."
            )
        # Print column names, never values, so an operator can spot legacy or
        # manually added columns such as users.role before promoting anyone.
        print(f"{table}: {', '.join(sorted(columns))}")
    print("Schema inspection passed; no tables or columns were changed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--email", help="Email of an existing verified account")
    parser.add_argument("--confirm", action="store_true", help="Confirm the intended database and account")
    parser.add_argument("--inspect-schema", action="store_true", help="Inspect and print the schema without changing it")
    args = parser.parse_args()

    if not os.getenv("DATABASE_URL"):
        raise SystemExit("Set DATABASE_URL to the intended database before running this command.")
    if not args.confirm and not args.inspect_schema:
        raise SystemExit("Re-run with --confirm after checking the database and account, or use --inspect-schema.")
    if not args.inspect_schema and not args.email:
        parser.error("--email is required when promoting an account")

    database_url = os.environ["DATABASE_URL"].replace("postgresql://", "postgresql+psycopg://")
    engine = create_engine(database_url, pool_pre_ping=True)
    try:
        # This happens before importing main, whose normal startup schema guard
        # is disabled below. A missing schema therefore cannot be auto-created.
        inspect_schema(engine)
        if args.inspect_schema:
            return

        os.environ["EKJAM_SKIP_CREATE_ALL"] = "1"
        from main import Session, User, UserRole

        email = args.email.strip().lower()
        with Session(engine) as session:
            user = session.scalar(select(User).where(User.email == email))
            if not user:
                raise SystemExit("No account exists with that email; register and verify it first.")
            if not user.verified:
                raise SystemExit("Verify the account before assigning super admin.")
            user_id = user.id
            row = session.get(UserRole, user_id)
            if row is None:
                row = UserRole(user_id=user_id, role="super_admin")
                session.add(row)
            else:
                row.role = "super_admin"
                row.updated_at = datetime.now(timezone.utc)
            session.commit()
        print(f"Super admin assigned to existing user #{user_id}.")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
