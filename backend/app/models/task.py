import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class TaskStatus(str, enum.Enum):
    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"


class ProcessingTask(Base):
    """A single FFmpeg video processing job (upload -> real 60 FPS output)."""

    __tablename__ = "processing_tasks"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    original_filename: Mapped[str] = mapped_column(String(512), nullable=False)
    input_path: Mapped[str] = mapped_column(String(1024), nullable=False)
    output_path: Mapped[str | None] = mapped_column(String(1024), nullable=True)

    target_fps: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    target_width: Mapped[int] = mapped_column(Integer, default=1080, nullable=False)
    target_height: Mapped[int] = mapped_column(Integer, default=1920, nullable=False)
    target_bitrate_kbps: Mapped[int] = mapped_column(Integer, default=10000, nullable=False)
    codec: Mapped[str] = mapped_column(String(16), default="libx264", nullable=False)
    # Source duration in seconds (probed via ffprobe) — used to enforce
    # TikTok's per-creator max_video_post_duration_sec before publishing.
    duration_seconds: Mapped[float | None] = mapped_column(nullable=True)

    status: Mapped[TaskStatus] = mapped_column(
        Enum(TaskStatus, name="task_status"), default=TaskStatus.PENDING, nullable=False
    )
    progress_percent: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    ffmpeg_pid: Mapped[int | None] = mapped_column(Integer, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Storage lifecycle: the raw upload is deleted right after processing
    # (it's never needed again once the output exists). The processed
    # output itself is auto-purged later by the cleanup service — either
    # once it has been published somewhere, or after MEDIA_RETENTION_HOURS
    # — so a subscription with unlimited uploads over N days never fills
    # the server's disk.
    input_purged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    output_purged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    user: Mapped["User"] = relationship(back_populates="tasks")
    publish_jobs: Mapped[list["PublishJob"]] = relationship(
        back_populates="task", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<ProcessingTask id={self.id} status={self.status}>"


class PublishPlatform(str, enum.Enum):
    TIKTOK = "tiktok"
    TELEGRAM = "telegram"


class PublishStatus(str, enum.Enum):
    PENDING = "pending"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"


class PublishJob(Base):
    """A direct-publish job (server-side) for a processed video."""

    __tablename__ = "publish_jobs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    task_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("processing_tasks.id", ondelete="CASCADE"), nullable=False, index=True
    )

    platform: Mapped[PublishPlatform] = mapped_column(
        Enum(PublishPlatform, name="publish_platform"), nullable=False
    )
    status: Mapped[PublishStatus] = mapped_column(
        Enum(PublishStatus, name="publish_status"), default=PublishStatus.PENDING, nullable=False
    )
    caption: Mapped[str | None] = mapped_column(Text, nullable=True)
    target_chat_id: Mapped[str | None] = mapped_column(String(128), nullable=True)

    external_reference: Mapped[str | None] = mapped_column(String(255), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    task: Mapped["ProcessingTask"] = relationship(back_populates="publish_jobs")

    def __repr__(self) -> str:  # pragma: no cover
        return f"<PublishJob id={self.id} platform={self.platform} status={self.status}>"
