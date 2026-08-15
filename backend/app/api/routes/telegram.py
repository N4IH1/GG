import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.task import ProcessingTask, PublishJob, PublishPlatform, PublishStatus, TaskStatus
from app.models.user import User
from app.schemas.telegram import TelegramSendRequest, TelegramSendResponse, TelegramStatus
from app.services import telegram_service
from app.services.cleanup_service import purge_task_output_if_eligible

router = APIRouter(prefix="/telegram", tags=["telegram"])


@router.get("/status", response_model=TelegramStatus)
def telegram_status() -> TelegramStatus:
    if not telegram_service.is_configured():
        return TelegramStatus(configured=False, bot_username=None)
    try:
        bot_username = telegram_service.get_bot_username()
    except Exception:
        bot_username = None
    return TelegramStatus(configured=True, bot_username=bot_username)


@router.post("/send/{task_id}", response_model=TelegramSendResponse)
def send_via_telegram(
    task_id: uuid.UUID,
    payload: TelegramSendRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TelegramSendResponse:
    if not telegram_service.is_configured():
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="إرسال Telegram غير مُفعّل من طرف الخادم بعد.",
        )

    task = db.get(ProcessingTask, task_id)
    if task is None or task.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    if task.status != TaskStatus.COMPLETED or not task.output_path:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="الفيديو لم تكتمل معالجته بعد.")
    if task.output_purged_at is not None or not Path(task.output_path).exists():
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="تم حذف هذا الفيديو تلقائيًا من التخزين. أعد رفع الملف الأصلي إذا احتجته مجددًا.",
        )

    try:
        chat_id = telegram_service.find_chat_id_by_username(payload.telegram_username)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"تعذر الاتصال ببوت Telegram: {exc}") from exc

    if chat_id is None:
        bot_username = None
        try:
            bot_username = telegram_service.get_bot_username()
        except Exception:
            pass
        hint = f"t.me/{bot_username}" if bot_username else "بوت Telegram"
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                f"لم يتم العثور على هذا المستخدم. اطلب منه فتح {hint} على Telegram والضغط على "
                "Start (أو إرسال /start) أولاً، ثم حاول مرة أخرى."
            ),
        )

    job = PublishJob(
        task_id=task.id,
        platform=PublishPlatform.TELEGRAM,
        status=PublishStatus.RUNNING,
        target_chat_id=str(chat_id),
    )
    db.add(job)
    db.commit()

    try:
        message_id = telegram_service.send_document(
            chat_id,
            task.output_path,
            f"frameboost_60fps_{task.original_filename}",
        )
    except Exception as exc:
        job.status = PublishStatus.FAILED
        job.error_message = str(exc)[:1000]
        db.commit()
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"فشل الإرسال عبر Telegram: {exc}") from exc

    job.status = PublishStatus.SUCCESS
    job.external_reference = message_id
    job.completed_at = datetime.now(timezone.utc)
    db.commit()

    purge_task_output_if_eligible(db, task.id)

    return TelegramSendResponse(success=True, message_id=message_id)
