from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import (
    get_current_admin_strict,
    verify_admin_ip_allowlist,
    verify_admin_portal_secret,
)
from app.db.session import get_db
from app.models.payment import Subscription
from app.models.user import User
from app.schemas.admin import (
    AdminStats,
    AdminUserOut,
    CreateClientRequest,
    CreateClientResponse,
    RenewSubscriptionRequest,
)
from app.services.admin_service import create_client, delete_user, get_admin_stats, renew_subscription

router = APIRouter(
    prefix="/admin-portal",
    tags=["admin-portal"],
    dependencies=[
        Depends(verify_admin_ip_allowlist),
        Depends(verify_admin_portal_secret),
        Depends(get_current_admin_strict),
    ],
)


@router.get("/stats", response_model=AdminStats)
def read_stats(db: Session = Depends(get_db)) -> AdminStats:
    return get_admin_stats(db)


@router.get("/users", response_model=list[AdminUserOut])
def list_users(db: Session = Depends(get_db)) -> list[AdminUserOut]:
    users = db.execute(select(User).order_by(User.created_at.desc())).scalars().all()
    ends_at_by_user = dict(
        db.execute(
            select(Subscription.user_id, func.max(Subscription.ends_at)).group_by(Subscription.user_id)
        ).all()
    )
    out = []
    for u in users:
        item = AdminUserOut.model_validate(u)
        item.subscription_ends_at = ends_at_by_user.get(u.id)
        out.append(item)
    return out


@router.post("/users", response_model=CreateClientResponse, status_code=status.HTTP_201_CREATED)
def create_new_client(payload: CreateClientRequest, db: Session = Depends(get_db)) -> CreateClientResponse:
    try:
        return create_client(db, payload)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/users/{user_id}/unban", response_model=AdminUserOut)
def unban_user(user_id: str, db: Session = Depends(get_db)) -> AdminUserOut:
    user = db.execute(select(User).where(User.user_id == user_id)).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    user.is_banned = False
    user.ban_reason = None
    user.locked_device_fingerprint = None  # allow re-locking to a new device on next login
    db.commit()
    db.refresh(user)
    return AdminUserOut.model_validate(user)


@router.post("/users/{user_id}/renew", response_model=AdminUserOut)
def renew_user_subscription(
    user_id: str, payload: RenewSubscriptionRequest, db: Session = Depends(get_db)
) -> AdminUserOut:
    """Reactivates a client whose subscription has expired (or extends an
    active one) by creating a new subscription period. Also lifts any ban
    so a lapsed customer can be brought back without a separate unban call.
    """
    user = db.execute(select(User).where(User.user_id == user_id)).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    new_ends_at = renew_subscription(db, user, payload)
    db.refresh(user)
    out = AdminUserOut.model_validate(user)
    out.subscription_ends_at = new_ends_at
    return out


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_user(user_id: str, db: Session = Depends(get_db)) -> None:
    """Permanently deletes a client account and all of its related data
    (device history, processing tasks, subscriptions) via cascade. This is
    irreversible — unlike unban/renew, there is no way to undo it.
    """
    user = db.execute(select(User).where(User.user_id == user_id)).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if user.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot delete an admin account.")

    delete_user(db, user)
