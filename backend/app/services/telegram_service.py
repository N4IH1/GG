"""Telegram Bot API integration — sends the processed 60 FPS file to a
user's own Telegram chat, as a *document* (not a re-compressed "video"
message) so Telegram doesn't touch the bitrate/FPS at all.

IMPORTANT Telegram platform limitation (not something fixable from our
code): a bot can never open a conversation with an arbitrary user just by
knowing their @username — Telegram's Bot API only allows sending private
messages to a numeric `chat_id`, and that numeric id only becomes known to
the bot *after* the user has messaged the bot at least once (e.g. tapped
Start / sent `/start`). So the real flow this module implements is:
  1. The user opens the bot's own chat (t.me/<bot_username>) and sends
     `/start` once.
  2. Our backend calls `getUpdates` and scans recent messages for one whose
     sender username matches what the user typed in our app, to resolve
     their numeric chat_id.
  3. Once resolved, `sendDocument` delivers the exact processed file.
"""

from functools import lru_cache

import requests

from app.core.config import settings

TELEGRAM_API_BASE = "https://api.telegram.org"


class TelegramNotConfigured(RuntimeError):
    """Raised when TELEGRAM_BOT_TOKEN is not set yet."""


class TelegramChatNotFound(RuntimeError):
    """Raised when the given username hasn't messaged the bot yet."""


def is_configured() -> bool:
    return bool(settings.TELEGRAM_BOT_TOKEN)


def _require_configured() -> None:
    if not is_configured():
        raise TelegramNotConfigured(
            "لم يتم إعداد بوت Telegram بعد. أضف TELEGRAM_BOT_TOKEN في إعدادات الخادم."
        )


def _api_url(method: str) -> str:
    return f"{TELEGRAM_API_BASE}/bot{settings.TELEGRAM_BOT_TOKEN}/{method}"


@lru_cache
def get_bot_username() -> str | None:
    """Cached lookup of the bot's own @username (via getMe), used to build
    the t.me/<username> link shown to the user so they know which bot to
    press Start on.
    """
    _require_configured()
    response = requests.get(_api_url("getMe"), timeout=10)
    response.raise_for_status()
    data = response.json()
    if not data.get("ok"):
        return None
    return data["result"].get("username")


def find_chat_id_by_username(username: str) -> int | None:
    """Scans recent updates (messages sent *to* the bot) for one whose
    sender's @username matches. Only works if that user has messaged the
    bot at least once — this is a Telegram platform restriction, not a
    limitation of this code. Returns the numeric chat id, or None.
    """
    _require_configured()
    target = username.lstrip("@").strip().lower()
    if not target:
        return None

    offset: int | None = None
    for _ in range(10):  # a handful of pages is plenty for a bot's own DM traffic
        params: dict = {"timeout": 0, "limit": 100}
        if offset is not None:
            params["offset"] = offset
        response = requests.get(_api_url("getUpdates"), params=params, timeout=15)
        response.raise_for_status()
        data = response.json()
        if not data.get("ok"):
            break
        results = data.get("result", [])
        if not results:
            break

        for update in results:
            offset = update["update_id"] + 1
            message = update.get("message") or update.get("channel_post")
            if not message:
                continue
            sender = message.get("from") or {}
            chat = message.get("chat") or {}
            sender_username = (sender.get("username") or chat.get("username") or "").lower()
            if sender_username == target:
                return chat.get("id") or sender.get("id")

        if len(results) < 100:
            break

    return None


def send_document(chat_id: int, file_path: str, filename: str, caption: str | None = None) -> str:
    """Sends the file as-is (no re-encoding on Telegram's end) via
    sendDocument, and returns the resulting Telegram message id.
    """
    _require_configured()
    with open(file_path, "rb") as fh:
        response = requests.post(
            _api_url("sendDocument"),
            data={"chat_id": chat_id, **({"caption": caption} if caption else {})},
            files={"document": (filename, fh, "video/mp4")},
            timeout=120,
        )
    response.raise_for_status()
    data = response.json()
    if not data.get("ok"):
        raise RuntimeError(f"Telegram sendDocument failed: {data.get('description')}")
    return str(data["result"]["message_id"])
