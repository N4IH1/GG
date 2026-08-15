import base64
from datetime import datetime, timedelta, timezone
from io import BytesIO
from typing import Any

import pyotp
import qrcode
from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(plain_password: str) -> str:
    return pwd_context.hash(plain_password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(subject: str, extra_claims: dict[str, Any] | None = None) -> str:
    """Issues a standard (customer-facing) access token."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode: dict[str, Any] = {"sub": subject, "exp": expire, "aud": "app"}
    if extra_claims:
        to_encode.update(extra_claims)
    return jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any] | None:
    try:
        return jwt.decode(
            token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM], audience="app"
        )
    except JWTError:
        return None


def create_admin_token(subject: str, extra_claims: dict[str, Any] | None = None) -> str:
    """Issues a short-lived admin-portal token, signed with a *different* secret
    and a distinct audience so a leaked customer-app token can never be used
    against the admin portal (and vice versa).
    """
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ADMIN_TOKEN_EXPIRE_MINUTES)
    to_encode: dict[str, Any] = {"sub": subject, "exp": expire, "aud": "admin-portal"}
    if extra_claims:
        to_encode.update(extra_claims)
    return jwt.encode(to_encode, settings.ADMIN_JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_admin_token(token: str) -> dict[str, Any] | None:
    try:
        return jwt.decode(
            token,
            settings.ADMIN_JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            audience="admin-portal",
        )
    except JWTError:
        return None


# --- TOTP (Google Authenticator-style) 2FA for admin accounts ---------------

def generate_totp_secret() -> str:
    return pyotp.random_base32()


def totp_provisioning_uri(secret: str, account_name: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(
        name=account_name, issuer_name="FrameBoost Admin"
    )


def totp_qr_code_data_uri(provisioning_uri: str) -> str:
    """Renders the provisioning URI as a QR code PNG, returned as a
    data: URI so the admin frontend can render it directly in an <img>
    without any extra file storage or endpoint.
    """
    img = qrcode.make(provisioning_uri)
    buffer = BytesIO()
    img.save(buffer, format="PNG")
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def verify_totp_code(secret: str, code: str) -> bool:
    if not code or not secret:
        return False
    return pyotp.TOTP(secret).verify(code.strip(), valid_window=1)


# --- Signed, time-limited public links (used for TikTok's PULL_FROM_URL) ---
# TikTok's servers must fetch the processed video over a public HTTPS URL
# with no auth header support, so we can't reuse the normal Bearer-token
# download endpoint. Instead we mint a short-lived HMAC-signed token scoped
# to one task_id, verified server-side, so the link can't be reused for any
# other file or after it expires.

def sign_public_video_token(task_id: str, *, expires_minutes: int = 90) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=expires_minutes)
    payload = {"task_id": task_id, "exp": expire, "aud": "public-video"}
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def verify_public_video_token(token: str) -> str | None:
    try:
        payload = jwt.decode(
            token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM], audience="public-video"
        )
        return payload.get("task_id")
    except JWTError:
        return None


def sign_tiktok_oauth_state(user_id: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=10)
    payload = {"sub": user_id, "exp": expire, "aud": "tiktok-oauth-state"}
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def verify_tiktok_oauth_state(state: str) -> str | None:
    try:
        payload = jwt.decode(
            state, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM], audience="tiktok-oauth-state"
        )
        return payload.get("sub")
    except JWTError:
        return None
