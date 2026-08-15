"""Official TikTok Content Posting API integration ("Direct Post").

This follows the documented flow at developers.tiktok.com exactly:
  1. OAuth: the creator authorizes our app for the `video.publish` scope
     (build_authorize_url -> exchange_code_for_token).
  2. /v2/post/publish/creator_info/query/ — MUST be called right before
     every publish to read that specific creator's allowed privacy levels;
     TikTok's review guidelines forbid hardcoding/pre-selecting a privacy
     level (it varies per creator, e.g. private accounts don't get
     PUBLIC_TO_EVERYONE at all).
  3. /v2/post/publish/video/init/ with source=PULL_FROM_URL — TikTok's own
     servers fetch the processed 60 FPS file from a public URL we host, so
     no extra client-side re-encoding/compression is introduced on our end.

IMPORTANT — this module is real, spec-compliant plumbing, but it will not
actually publish anything until:
  - TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET are set to a real app you
    register at developers.tiktok.com with the `video.publish` scope
    approved, and
  - PUBLIC_BASE_URL's domain is verified in the TikTok developer portal
    (required for PULL_FROM_URL), and
  - until TikTok approves the Content Posting API audit, direct posts are
    forced to SELF_ONLY (visible only to the connected creator) — this is a
    TikTok-side restriction, not something fixable from our code.
Once TikTok is out of our control preserves/rejects the requested 60fps —
see the pre-delivery notes in videos.py for what we control vs. don't.
"""

from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import requests

from app.core.config import settings

TIKTOK_AUTH_URL = "https://www.tiktok.com/v2/auth/authorize/"
TIKTOK_TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/"
TIKTOK_CREATOR_INFO_URL = "https://open.tiktokapis.com/v2/post/publish/creator_info/query/"
TIKTOK_PUBLISH_INIT_URL = "https://open.tiktokapis.com/v2/post/publish/video/init/"
TIKTOK_PUBLISH_STATUS_URL = "https://open.tiktokapis.com/v2/post/publish/status/fetch/"


class TikTokNotConfigured(RuntimeError):
    """Raised when TIKTOK_CLIENT_KEY/SECRET/redirect are not set yet."""


def is_configured() -> bool:
    return bool(settings.TIKTOK_CLIENT_KEY and settings.TIKTOK_CLIENT_SECRET and settings.TIKTOK_REDIRECT_URI)


def _require_configured() -> None:
    if not is_configured():
        raise TikTokNotConfigured(
            "لم يتم إعداد ربط TikTok بعد. أضف TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET / "
            "TIKTOK_REDIRECT_URI في إعدادات الخادم (يتطلب تطبيق مسجل في developers.tiktok.com)."
        )


def build_authorize_url(state: str) -> str:
    _require_configured()
    params = {
        "client_key": settings.TIKTOK_CLIENT_KEY,
        "scope": "video.publish,user.info.basic",
        "response_type": "code",
        "redirect_uri": settings.TIKTOK_REDIRECT_URI,
        "state": state,
    }
    return f"{TIKTOK_AUTH_URL}?{urlencode(params)}"


def exchange_code_for_token(code: str) -> dict:
    _require_configured()
    response = requests.post(
        TIKTOK_TOKEN_URL,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        data={
            "client_key": settings.TIKTOK_CLIENT_KEY,
            "client_secret": settings.TIKTOK_CLIENT_SECRET,
            "code": code,
            "grant_type": "authorization_code",
            "redirect_uri": settings.TIKTOK_REDIRECT_URI,
        },
        timeout=15,
    )
    response.raise_for_status()
    return response.json()


def refresh_access_token(refresh_token: str) -> dict:
    _require_configured()
    response = requests.post(
        TIKTOK_TOKEN_URL,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        data={
            "client_key": settings.TIKTOK_CLIENT_KEY,
            "client_secret": settings.TIKTOK_CLIENT_SECRET,
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
        },
        timeout=15,
    )
    response.raise_for_status()
    return response.json()


def query_creator_info(access_token: str) -> dict:
    """Must be called immediately before every publish per TikTok's
    guidelines — the returned `privacy_level_options` is what the UI must
    present to the user (never hardcoded / pre-selected).
    """
    response = requests.post(
        TIKTOK_CREATOR_INFO_URL,
        headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json; charset=UTF-8"},
        timeout=15,
    )
    response.raise_for_status()
    return response.json()["data"]


def init_direct_post_from_url(
    access_token: str,
    *,
    video_url: str,
    title: str,
    privacy_level: str,
    disable_comment: bool = False,
    disable_duet: bool = False,
    disable_stitch: bool = False,
    is_your_brand: bool = False,
    is_branded_content: bool = False,
) -> str:
    """Kicks off a Direct Post via PULL_FROM_URL — TikTok's servers fetch
    `video_url` (our processed 60 FPS output) themselves. Returns the
    `publish_id` used to poll /status/fetch/ for completion.
    """
    post_info: dict = {
        "title": title,
        "privacy_level": privacy_level,
        "disable_duet": disable_duet,
        "disable_comment": disable_comment,
        "disable_stitch": disable_stitch,
    }
    if is_your_brand:
        post_info["brand_content_toggle"] = True
    if is_branded_content:
        post_info["brand_organic_toggle"] = True

    payload = {
        "post_info": post_info,
        "source_info": {
            "source": "PULL_FROM_URL",
            "video_url": video_url,
        },
    }
    response = requests.post(
        TIKTOK_PUBLISH_INIT_URL,
        headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json; charset=UTF-8"},
        json=payload,
        timeout=15,
    )
    response.raise_for_status()
    data = response.json()
    error = data.get("error", {})
    if error.get("code") not in (None, "ok"):
        raise RuntimeError(f"TikTok publish init failed: {error.get('code')} - {error.get('message')}")
    return data["data"]["publish_id"]


def get_publish_status(access_token: str, publish_id: str) -> dict:
    response = requests.post(
        TIKTOK_PUBLISH_STATUS_URL,
        headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json; charset=UTF-8"},
        json={"publish_id": publish_id},
        timeout=15,
    )
    response.raise_for_status()
    return response.json()["data"]


def token_expiry_from_response(expires_in_seconds: int) -> datetime:
    return datetime.now(timezone.utc) + timedelta(seconds=expires_in_seconds)
