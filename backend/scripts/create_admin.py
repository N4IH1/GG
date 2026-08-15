"""Bootstrap the first admin user directly in the database.

Usage:
    python -m scripts.create_admin
"""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import Base, SessionLocal, engine
from app.models.user import User


def main() -> None:
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        existing = db.execute(
            select(User).where(User.user_id == settings.ADMIN_BOOTSTRAP_USER_ID)
        ).scalar_one_or_none()
        if existing is not None:
            print(f"Admin '{settings.ADMIN_BOOTSTRAP_USER_ID}' already exists.")
            return

        admin = User(
            user_id=settings.ADMIN_BOOTSTRAP_USER_ID,
            hashed_password=hash_password(settings.ADMIN_BOOTSTRAP_PASSWORD),
            is_admin=True,
            is_pro=True,
        )
        db.add(admin)
        db.commit()
        print(f"Created admin user '{settings.ADMIN_BOOTSTRAP_USER_ID}'.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
