from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import admin, admin_auth, auth, telegram, tiktok, videos
from app.core.config import settings
from app.core.security_headers import SecurityHeadersMiddleware
from app.services.cleanup_service import start_cleanup_scheduler

app = FastAPI(title="FrameBoost API", version="0.1.0")


@app.on_event("startup")
def _start_background_jobs() -> None:
    # Periodically purges processed videos from disk once they've been
    # published or outlived MEDIA_OUTPUT_RETENTION_HOURS, so unlimited
    # uploads over a subscription's lifetime never fill the server's disk.
    start_cleanup_scheduler()

app.add_middleware(SecurityHeadersMiddleware)

# The customer app and the (fully separate) admin portal each have their own
# allowed origin — no wildcard "*", and no shared origin between the two.
_allowed_origins = list(
    {*settings.cors_allowed_origins_list, *settings.admin_cors_allowed_origins_list}
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(admin_auth.router)
app.include_router(videos.router)
app.include_router(tiktok.router)
app.include_router(telegram.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
