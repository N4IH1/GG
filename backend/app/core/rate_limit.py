"""Simple in-memory fixed-window rate limiter for brute-force protection on
login endpoints.

This is process-local (fine for a single backend instance / dev deployment).
For a multi-instance production deployment, back this with Redis instead.
"""

import threading
import time
from collections import defaultdict

from fastapi import HTTPException, Request, status

from app.core.config import settings

_lock = threading.Lock()
_attempts: dict[str, list[float]] = defaultdict(list)


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def enforce_login_rate_limit(request: Request, identifier: str) -> None:
    """Raises HTTP 429 if the (ip, identifier) pair has exceeded the allowed
    number of login attempts within the configured time window.
    """
    key = f"{_client_ip(request)}:{identifier.lower()}"
    now = time.monotonic()
    window = settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS
    max_attempts = settings.LOGIN_RATE_LIMIT_ATTEMPTS

    with _lock:
        attempts = [t for t in _attempts[key] if now - t < window]
        if len(attempts) >= max_attempts:
            _attempts[key] = attempts
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="محاولات دخول كثيرة جدًا. حاول مرة أخرى بعد قليل.",
            )
        attempts.append(now)
        _attempts[key] = attempts
