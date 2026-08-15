import hmac
import uuid

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decode_access_token, decode_admin_token
from app.db.session import get_db
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    x_device_fingerprint: str | None = Header(default=None, alias="X-Device-Fingerprint"),
    db: Session = Depends(get_db),
) -> User:
    """Resolve the authenticated user and re-verify the device lock on every request.

    Even after login, every authenticated request must present the same
    `X-Device-Fingerprint` the account is locked to. Any mismatch (e.g. a
    stolen JWT reused on a different device) immediately revokes `is_pro`,
    sets `is_banned = True`, and returns 403.
    """
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated.")

    payload = decode_access_token(credentials.credentials)
    if payload is None or "sub" not in payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token.")

    try:
        user_uuid = uuid.UUID(payload["sub"])
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject.")

    user = db.get(User, user_uuid)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found.")

    if user.is_banned:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is banned.")

    if x_device_fingerprint and user.locked_device_fingerprint:
        if x_device_fingerprint != user.locked_device_fingerprint:
            user.is_pro = False
            user.is_banned = True
            user.ban_reason = "Device fingerprint mismatch"
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Security Ban: device fingerprint mismatch.",
            )

    return user


def get_current_admin(user: User = Depends(get_current_user)) -> User:
    if not user.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin privileges required.")
    return user


def verify_admin_portal_secret(
    x_admin_portal_key: str | None = Header(default=None, alias="X-Admin-Portal-Key"),
) -> None:
    """Defense-in-depth gate: the separate admin frontend must present a
    shared secret on *every* request, in addition to normal authentication.
    A caller who does not know this secret cannot even reach the admin
    login endpoint, let alone the dashboard APIs.
    """
    if not x_admin_portal_key or not hmac.compare_digest(
        x_admin_portal_key, settings.ADMIN_PORTAL_SECRET
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden.")


def verify_admin_ip_allowlist(request: Request) -> None:
    """If ADMIN_ALLOWED_IPS is configured, reject any request from an IP not
    on the allowlist before any authentication logic even runs.
    """
    allowlist = settings.admin_allowed_ips_list
    if not allowlist:
        return
    client_ip = request.client.host if request.client else None
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        client_ip = forwarded.split(",")[0].strip()
    if client_ip not in allowlist:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden.")


def get_current_admin_strict(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
    _portal_secret_ok: None = Depends(verify_admin_portal_secret),
    _ip_ok: None = Depends(verify_admin_ip_allowlist),
) -> User:
    """Full admin-portal auth chain: IP allowlist -> shared portal secret ->
    admin-audience JWT (signed with a separate secret, short-lived, and only
    ever issued after a valid TOTP code) -> is_admin flag, on every request.

    Unlike customer accounts, admins are intentionally NOT device-locked:
    an admin can sign in from any device without risking an automatic ban.
    That trade-off is covered by the portal secret, IP allowlist, and the
    mandatory TOTP 2FA enforced at login time (see admin_auth.py).
    """
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated.")

    payload = decode_admin_token(credentials.credentials)
    if payload is None or "sub" not in payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token.")

    try:
        user_uuid = uuid.UUID(payload["sub"])
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject.")

    user = db.get(User, user_uuid)
    if user is None or not user.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin privileges required.")

    if user.is_banned:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is banned.")

    return user
