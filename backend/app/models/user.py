import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class User(Base):
    """A FrameBoost customer account.

    Accounts are created only by an admin (no public sign-up). Login is
    performed using `user_id` + `password`. Each account is locked to the
    first device fingerprint it authenticates from.
    """

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )

    # Public-facing login identifier (not an email, chosen by admin).
    user_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)

    display_name: Mapped[str | None] = mapped_column(String(128), nullable=True)

    is_admin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_pro: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_banned: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    ban_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)

    # The single fingerprint this account is locked to. NULL until first login.
    # NOTE: the device lock only applies to customer accounts. Admin accounts
    # (is_admin=True) are exempt so an admin can sign in from any device -
    # they are instead protected by password + TOTP 2FA (see below).
    locked_device_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)

    # TOTP (Google Authenticator-style) two-factor secret for admin accounts.
    # NULL until the admin completes the one-time QR setup. `totp_enabled`
    # only flips to True once the admin has proven they scanned the code by
    # submitting a valid 6-digit code back.
    totp_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)
    totp_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    devices: Mapped[list["DeviceFingerprint"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    tasks: Mapped[list["ProcessingTask"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    subscriptions: Mapped[list["Subscription"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<User user_id={self.user_id!r} is_pro={self.is_pro} is_banned={self.is_banned}>"
