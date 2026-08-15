"""One-off migration: add totp_secret / totp_enabled columns to users, and
unban + unlock any existing admin account (admins are no longer device-locked
or auto-banned; they use TOTP 2FA instead).

Usage:
    python -m scripts.migrate_totp_columns
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[1]))

from sqlalchemy import text

from app.db.session import engine


def main() -> None:
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret VARCHAR(64)"))
        conn.execute(
            text(
                "ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE"
            )
        )
        # Admins are exempt from device-lock/ban; clear any stale ban/lock
        # state on existing admin accounts so they can log back in and set
        # up TOTP fresh.
        result = conn.execute(
            text(
                "UPDATE users SET is_banned = FALSE, ban_reason = NULL, "
                "locked_device_fingerprint = NULL WHERE is_admin = TRUE"
            )
        )
        print(f"Columns ensured. Reset ban/device-lock on {result.rowcount} admin account(s).")


if __name__ == "__main__":
    main()
