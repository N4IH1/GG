import uuid
from datetime import datetime

from pydantic import BaseModel


class ProcessingTaskOut(BaseModel):
    id: uuid.UUID
    status: str
    progress_percent: int
    target_fps: int
    target_width: int
    target_height: int
    target_bitrate_kbps: int
    codec: str
    duration_seconds: float | None
    error_message: str | None
    original_filename: str
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    output_purged_at: datetime | None

    model_config = {"from_attributes": True}


class UploadResponse(BaseModel):
    task_id: uuid.UUID
    status: str
