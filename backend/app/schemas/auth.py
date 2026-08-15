import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: str
    is_pro: bool
    is_admin: bool
    subscription_ends_at: datetime | None = None


class CurrentUser(BaseModel):
    id: uuid.UUID
    user_id: str
    is_pro: bool
    is_admin: bool
    is_banned: bool
    subscription_ends_at: datetime | None = None

    model_config = {"from_attributes": True}
