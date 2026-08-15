import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.db.session import get_db
from app.models.task import ProcessingTask, TaskStatus
from app.models.user import User
from app.schemas.video import ProcessingTaskOut, UploadResponse
from app.services.video_service import start_processing_in_background

router = APIRouter(prefix="/videos", tags=["videos"])

# Fixed, real 60 FPS pipeline — 120 FPS has been removed from the product.
# TARGET_WIDTH/HEIGHT below are only the *portrait default*; the actual
# processing step (video_service.resolve_target_dimensions) detects the
# source's real orientation via ffprobe and keeps landscape sources (e.g.
# PUBG/gaming captures) landscape instead of force-cropping everything into
# a vertical frame. These two stay as the fallback if that probe fails.
TARGET_FPS = 60
TARGET_WIDTH = 1080
TARGET_HEIGHT = 1920
TARGET_BITRATE_KBPS = 10_000  # 10 Mbps, within the required 8-12 Mbps band
CODEC = "libx264"

ALLOWED_EXTENSIONS = {".mp4", ".mov", ".m4v", ".avi", ".mkv", ".webm"}
MAX_UPLOAD_BYTES = 500 * 1024 * 1024  # 500 MB


@router.post("/upload", response_model=UploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_video(
    file: UploadFile,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UploadResponse:
    if not current_user.is_pro:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="يتطلب اشتراك Pro نشطًا لمعالجة الفيديو.",
        )

    original_name = file.filename or "upload"
    suffix = Path(original_name).suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"صيغة غير مدعومة: {suffix}",
        )

    upload_dir = Path(settings.MEDIA_UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)

    task_id = uuid.uuid4()
    input_path = upload_dir / f"{task_id}{suffix}"

    size = 0
    with open(input_path, "wb") as out_file:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                out_file.close()
                input_path.unlink(missing_ok=True)
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="حجم الملف يتجاوز الحد المسموح به (500 ميجابايت).",
                )
            out_file.write(chunk)

    task = ProcessingTask(
        id=task_id,
        user_id=current_user.id,
        original_filename=original_name,
        input_path=str(input_path),
        target_fps=TARGET_FPS,
        target_width=TARGET_WIDTH,
        target_height=TARGET_HEIGHT,
        target_bitrate_kbps=TARGET_BITRATE_KBPS,
        codec=CODEC,
        status=TaskStatus.PENDING,
    )
    db.add(task)
    db.commit()

    start_processing_in_background(task.id)

    return UploadResponse(task_id=task.id, status=task.status.value)


@router.get("/status/{task_id}", response_model=ProcessingTaskOut)
def get_task_status(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProcessingTaskOut:
    task = db.get(ProcessingTask, task_id)
    if task is None or task.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    return ProcessingTaskOut.model_validate(task)


@router.get("/{task_id}/download")
def download_result(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    task = db.get(ProcessingTask, task_id)
    if task is None or task.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    if task.status != TaskStatus.COMPLETED or not task.output_path:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Task is not completed yet.")
    if task.output_purged_at is not None or not Path(task.output_path).exists():
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="تم حذف هذا الفيديو تلقائيًا من التخزين (نُشر مسبقًا أو انتهت مدة الاحتفاظ به). أعد رفع الملف الأصلي إذا احتجته مجددًا.",
        )

    return FileResponse(
        task.output_path,
        media_type="video/mp4",
        filename=f"frameboost_60fps_{task.original_filename}",
    )
