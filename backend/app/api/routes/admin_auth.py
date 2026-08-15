from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.deps import verify_admin_ip_allowlist, verify_admin_portal_secret
from app.core.rate_limit import enforce_login_rate_limit
from app.core.security import (
    create_admin_token,
    generate_totp_secret,
    totp_provisioning_uri,
    totp_qr_code_data_uri,
    verify_totp_code,
)
from app.db.session import get_db
from app.schemas.admin_auth import (
    AdminLoginChallengeResponse,
    AdminLoginRequest,
    AdminLoginResponse,
    AdminVerifyOtpRequest,
)
from app.services.auth_service import authenticate_admin_credentials
from app.core.config import settings

router = APIRouter(
    prefix="/admin-portal",
    tags=["admin-portal"],
    dependencies=[Depends(verify_admin_ip_allowlist), Depends(verify_admin_portal_secret)],
)

# Admin accounts are NOT device-locked (unlike customers): an admin must be
# able to sign in from any device/browser without ever risking an automatic
# ban. Security here instead relies on: IP allowlist + shared portal secret
# (checked above on every route) + password + mandatory TOTP 2FA below.


@router.post("/login", response_model=AdminLoginChallengeResponse)
def admin_login_step1(
    payload: AdminLoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AdminLoginChallengeResponse:
    """Step 1: verify user_id + password only. Never issues a token here -
    a valid TOTP code is always required afterwards, via /login/verify-otp.
    """
    enforce_login_rate_limit(request, payload.user_id)

    user = authenticate_admin_credentials(db, user_id=payload.user_id, password=payload.password)

    if not user.totp_enabled:
        # First time (or an admin reset by a superadmin): (re)issue a fresh
        # secret and show it as a QR code. It only becomes active once the
        # admin proves they scanned it by submitting a valid code below.
        if not user.totp_secret:
            user.totp_secret = generate_totp_secret()
            db.commit()
            db.refresh(user)
        uri = totp_provisioning_uri(user.totp_secret, account_name=user.user_id)
        return AdminLoginChallengeResponse(
            status="totp_setup_required",
            provisioning_uri=uri,
            qr_code_data_uri=totp_qr_code_data_uri(uri),
            secret=user.totp_secret,
        )

    return AdminLoginChallengeResponse(status="totp_required")


@router.post("/login/verify-otp", response_model=AdminLoginResponse)
def admin_login_step2(
    payload: AdminVerifyOtpRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AdminLoginResponse:
    """Step 2: re-verify user_id + password, then require a valid 6-digit
    TOTP code (from the authenticator app) before issuing the admin token.
    On the very first successful code, this also permanently enables 2FA.
    """
    enforce_login_rate_limit(request, payload.user_id)

    user = authenticate_admin_credentials(db, user_id=payload.user_id, password=payload.password)

    if not user.totp_secret or not verify_totp_code(user.totp_secret, payload.otp_code):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="رمز التحقق غير صحيح.")

    if not user.totp_enabled:
        user.totp_enabled = True
        db.commit()
        db.refresh(user)

    token = create_admin_token(subject=str(user.id), extra_claims={"user_id": user.user_id})
    return AdminLoginResponse(
        access_token=token,
        user_id=user.user_id,
        expires_in_minutes=settings.ADMIN_TOKEN_EXPIRE_MINUTES,
    )
