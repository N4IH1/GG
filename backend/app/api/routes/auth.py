from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.rate_limit import enforce_login_rate_limit
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import CurrentUser, LoginRequest, LoginResponse
from app.services.auth_service import authenticate_user, get_subscription_ends_at, issue_token_for_user

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
    x_device_fingerprint: str | None = Header(default=None, alias="X-Device-Fingerprint"),
) -> LoginResponse:
    if not x_device_fingerprint:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing X-Device-Fingerprint header.",
        )

    enforce_login_rate_limit(request, payload.user_id)

    user = authenticate_user(
        db,
        user_id=payload.user_id,
        password=payload.password,
        device_fingerprint=x_device_fingerprint,
        user_agent=request.headers.get("user-agent"),
        ip_address=request.client.host if request.client else None,
        reject_admin=True,
    )

    token = issue_token_for_user(user)
    return LoginResponse(
        access_token=token,
        user_id=user.user_id,
        is_pro=user.is_pro,
        is_admin=user.is_admin,
        subscription_ends_at=get_subscription_ends_at(db, user.id),
    )


@router.get("/me", response_model=CurrentUser)
def me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> CurrentUser:
    data = CurrentUser.model_validate(current_user)
    data.subscription_ends_at = get_subscription_ends_at(db, current_user.id)
    return data
