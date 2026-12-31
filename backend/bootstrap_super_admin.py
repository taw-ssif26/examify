"""Manually promote an existing verified account to super admin.

Run only against the intended database. This never creates an account and never
accepts a role from public registration.
"""

import argparse
import os
from datetime import datetime, timezone

from sqlalchemy import select


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--email", required=True, help="Email of an existing verified account")
    parser.add_argument("--confirm", action="store_true", help="Confirm the intended database and account")
    args = parser.parse_args()

    if not os.getenv("DATABASE_URL"):
        raise SystemExit("Set DATABASE_URL to the intended database before running this command.")
    if not args.confirm:
        raise SystemExit("Re-run with --confirm after checking the database and account.")

    from main import Session, User, UserRole, engine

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


if __name__ == "__main__":
    main()
