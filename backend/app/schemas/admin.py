import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class AdminStats(BaseModel):
    total_users: int
    active_pro_users: int
    banned_devices_count: int
    estimated_revenue_iqd: int


class AdminUserOut(BaseModel):
    id: uuid.UUID
    user_id: str
    display_name: str | None
    is_pro: bool
    is_admin: bool
    is_banned: bool
    locked_device_fingerprint: str | None
    created_at: datetime
    last_login_at: datetime | None
    subscription_ends_at: datetime | None = None

    model_config = {"from_attributes": True}


class RenewSubscriptionRequest(BaseModel):
    subscription_days: int = Field(default=30, ge=1, le=3650)
    price_iqd: int = Field(default=25000, ge=0)
    # If True (default), the new period starts from "now". If False and the
    # user still has time left on an existing subscription, it starts from
    # the current expiry instead, so renewing early doesn't lose paid days.
    extend_from_now: bool = True


class CreateClientRequest(BaseModel):
    user_id: str = Field(min_length=3, max_length=64)
    display_name: str | None = Field(default=None, max_length=128)
    password: str | None = Field(
        default=None,
        min_length=8,
        max_length=128,
        description="If omitted, a strong random password is generated.",
    )
    activate_pro: bool = True
    subscription_days: int = Field(default=30, ge=1, le=3650)
    price_iqd: int = Field(default=25000, ge=0)


class CreateClientResponse(BaseModel):
    user_id: str
    password: str
    is_pro: bool
    subscription_ends_at: datetime | None
