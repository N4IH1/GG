from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration, loaded from environment variables / .env file."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Database
    DATABASE_URL: str = "postgresql+psycopg2://frameboost:frameboost@localhost:5432/frameboost"

    # JWT / Auth
    JWT_SECRET_KEY: str = "change-me-to-a-long-random-secret"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    # Admin portal (separate app/domain) hardening
    ADMIN_JWT_SECRET_KEY: str = "change-me-to-a-different-long-random-admin-secret"
    ADMIN_TOKEN_EXPIRE_MINUTES: int = 20
    ADMIN_PORTAL_SECRET: str = "change-me-to-a-long-random-portal-secret"
    # Comma-separated IPs allowed to reach the admin portal. Empty = allow any (not recommended).
    ADMIN_ALLOWED_IPS: str = ""

    # CORS: comma-separated list of allowed origins for the main app.
    CORS_ALLOWED_ORIGINS: str = "http://localhost:5173"
    # Comma-separated list of allowed origins for the separate admin app.
    ADMIN_CORS_ALLOWED_ORIGINS: str = "http://localhost:5174"

    # Login brute-force protection
    LOGIN_RATE_LIMIT_ATTEMPTS: int = 5
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = 60

    # Telegram
    TELEGRAM_BOT_TOKEN: str = ""
    TELEGRAM_DEFAULT_CHAT_ID: str = ""

    # TikTok Content Posting API (official, server-to-server "Direct Post").
    # Left blank by default — the /videos/tiktok/* routes return a clear
    # "not configured" error until these are filled in with a real app
    # registered at developers.tiktok.com (requires the video.publish scope
    # + a verified domain for PULL_FROM_URL, see TIKTOK_INTEGRATION.md).
    TIKTOK_CLIENT_KEY: str = ""
    TIKTOK_CLIENT_SECRET: str = ""
    TIKTOK_REDIRECT_URI: str = ""
    # Public base URL (must be on TikTok's verified domain/URL-prefix) used
    # to build the PULL_FROM_URL link TikTok's servers fetch the processed
    # video from, e.g. https://api.yourdomain.com
    PUBLIC_BASE_URL: str = ""
    TIKTOK_SESSION_STATE_PATH: str = "./storage/tiktok_session.json"

    # Media storage
    MEDIA_UPLOAD_DIR: str = "./storage/uploads"
    MEDIA_OUTPUT_DIR: str = "./storage/outputs"
    # Auto-cleanup: a completed video's raw upload is deleted immediately
    # after processing (it's never needed again). The processed *output*
    # is auto-purged from disk either as soon as it has a successful
    # publish job (TikTok/Telegram), or after this many hours — whichever
    # comes first — so a subscription with unlimited uploads over many
    # days never fills the server's disk.
    MEDIA_OUTPUT_RETENTION_HOURS: int = 48
    MEDIA_CLEANUP_INTERVAL_MINUTES: int = 15

    # Admin bootstrap
    ADMIN_BOOTSTRAP_USER_ID: str = "admin"
    ADMIN_BOOTSTRAP_PASSWORD: str = "change-me"

    @property
    def cors_allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ALLOWED_ORIGINS.split(",") if o.strip()]

    @property
    def admin_cors_allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.ADMIN_CORS_ALLOWED_ORIGINS.split(",") if o.strip()]

    @property
    def admin_allowed_ips_list(self) -> list[str]:
        return [ip.strip() for ip in self.ADMIN_ALLOWED_IPS.split(",") if ip.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
