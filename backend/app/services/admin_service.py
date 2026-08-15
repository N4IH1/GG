"""Admin dashboard business logic: real DB-backed stats and client provisioning.

No mock data anywhere here — every figure is computed from live SQLAlchemy
queries against PostgreSQL.
"""

import secrets
import string
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.device import DeviceFingerprint
from app.models.payment import Subscription
from app.models.user import User
from app.schemas.admin import (
    AdminStats,
    CreateClientRequest,
    CreateClientResponse,
    RenewSubscriptionRequest,
)

_PASSWORD_ALPHABET = string.ascii_letters + string.digits


def _generate_password(length: int = 12) -> str:
    return "".join(secrets.choice(_PASSWORD_ALPHABET) for _ in range(length))


def get_admin_stats(db: Session) -> AdminStats:
    total_users = db.execute(select(func.count()).select_from(User)).scalar_one()

    active_pro_users = db.execute(
        select(func.count()).select_from(User).where(User.is_pro.is_(True), User.is_banned.is_(False))
    ).scalar_one()

    banned_devices_count = db.execute(
        select(func.count()).select_from(DeviceFingerprint).where(DeviceFingerprint.was_blocked.is_(True))
    ).scalar_one()

    estimated_revenue_iqd = db.execute(
        select(func.coalesce(func.sum(Subscription.price_iqd), 0))
    ).scalar_one()

    return AdminStats(
        total_users=total_users,
        active_pro_users=active_pro_users,
        banned_devices_count=banned_devices_count,
        estimated_revenue_iqd=int(estimated_revenue_iqd),
    )


def create_client(db: Session, payload: CreateClientRequest) -> CreateClientResponse:
    existing = db.execute(select(User).where(User.user_id == payload.user_id)).scalar_one_or_none()
    if existing is not None:
        raise ValueError(f"User '{payload.user_id}' already exists.")

    plain_password = payload.password or _generate_password()

    user = User(
        user_id=payload.user_id,
        hashed_password=hash_password(plain_password),
        display_name=payload.display_name,
        is_pro=payload.activate_pro,
    )
    db.add(user)
    db.flush()  # populate user.id before creating the subscription

    subscription_ends_at: datetime | None = None
    if payload.activate_pro:
        subscription_ends_at = datetime.now(timezone.utc) + timedelta(days=payload.subscription_days)
        db.add(
            Subscription(
                user_id=user.id,
                ends_at=subscription_ends_at,
                price_iqd=payload.price_iqd,
            )
        )

    db.commit()

    return CreateClientResponse(
        user_id=user.user_id,
        password=plain_password,
        is_pro=user.is_pro,
        subscription_ends_at=subscription_ends_at,
    )


def renew_subscription(db: Session, user: User, payload: RenewSubscriptionRequest) -> datetime:
    """Reactivates a user whose subscription has lapsed (or extends one that
    hasn't), and creates a new Subscription record for the admin's revenue
    tally. Also clears any ban, since the whole point of "renew" is letting
    a customer back in after their access lapsed.
    """
    now = datetime.now(timezone.utc)

    current_ends_at = db.execute(
        select(func.max(Subscription.ends_at)).where(Subscription.user_id == user.id)
    ).scalar_one_or_none()

    if not payload.extend_from_now and current_ends_at and current_ends_at > now:
        start_from = current_ends_at
    else:
        start_from = now

    new_ends_at = start_from + timedelta(days=payload.subscription_days)

    db.add(Subscription(user_id=user.id, ends_at=new_ends_at, price_iqd=payload.price_iqd))
    user.is_pro = True
    user.is_banned = False
    user.ban_reason = None
    db.commit()
    return new_ends_at


def delete_user(db: Session, user: User) -> None:
    db.delete(user)
    db.commit()
