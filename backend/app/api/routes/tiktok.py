import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.security import (
    sign_public_video_token,
    sign_tiktok_oauth_state,
    verify_public_video_token,
    verify_tiktok_oauth_state,
)
from app.db.session import get_db
from app.models.task import ProcessingTask, PublishJob, PublishPlatform, PublishStatus, TaskStatus
from app.models.tiktok_account import TikTokAccount
from app.models.user import User
from app.schemas.tiktok import (
    TikTokAuthorizeResponse,
    TikTokConnectionStatus,
    TikTokCreatorInfo,
    TikTokPublishRequest,
    TikTokPublishResponse,
    TikTokPublishStatus,
)
from app.services import tiktok_service
from app.services.cleanup_service import purge_task_output_if_eligible

router = APIRouter(prefix="/tiktok", tags=["tiktok"])


def _get_valid_access_token(db: Session, account: TikTokAccount) -> str:
    """Returns a usable access token, transparently refreshing it if expired."""
    now = datetime.now(timezone.utc)
    if account.access_token_expires_at > now:
        return account.access_token

    if account.refresh_token_expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="انتهت صلاحية ربط TikTok. أعد ربط الحساب من جديد.",
        )

    data = tiktok_service.refresh_access_token(account.refresh_token)
    account.access_token = data["access_token"]
    account.refresh_token = data.get("refresh_token", account.refresh_token)
    account.access_token_expires_at = tiktok_service.token_expiry_from_response(data["expires_in"])
    account.refresh_token_expires_at = tiktok_service.token_expiry_from_response(
        data.get("refresh_expires_in", 3600 * 24 * 30)
    )
    db.commit()
    return account.access_token


@router.get("/status", response_model=TikTokConnectionStatus)
def tiktok_status(
    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> TikTokConnectionStatus:
    account = db.execute(
        select(TikTokAccount).where(TikTokAccount.user_id == current_user.id)
    ).scalar_one_or_none()
    return TikTokConnectionStatus(
        connected=account is not None,
        creator_username=account.creator_username if account else None,
        configured=tiktok_service.is_configured(),
    )


@router.get("/connect", response_model=TikTokAuthorizeResponse)
def tiktok_connect(current_user: User = Depends(get_current_user)) -> TikTokAuthorizeResponse:
    if not tiktok_service.is_configured():
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=(
                "ربط TikTok غير مُفعّل من طرف الخادم بعد. يتطلب تسجيل تطبيق في "
                "developers.tiktok.com والحصول على موافقة صلاحية video.publish."
            ),
        )
    state = sign_tiktok_oauth_state(str(current_user.id))
    return TikTokAuthorizeResponse(authorize_url=tiktok_service.build_authorize_url(state))


@router.get("/callback")
def tiktok_callback(code: str, state: str, db: Session = Depends(get_db)) -> RedirectResponse:
    """TikTok redirects the creator's browser here after they approve the
    OAuth consent screen. No Bearer auth is possible on this hop — the
    signed `state` value (minted in /connect) is what ties this callback
    back to the FrameBoost user who initiated it.
    """
    frontend_url = settings.cors_allowed_origins_list[0] if settings.cors_allowed_origins_list else "/"
    user_id_str = verify_tiktok_oauth_state(state)
    if user_id_str is None:
        return RedirectResponse(f"{frontend_url}/dashboard?tiktok=invalid_state")

    try:
        token_data = tiktok_service.exchange_code_for_token(code)
        access_token = token_data["access_token"]
        creator = tiktok_service.query_creator_info(access_token)
    except Exception:
        return RedirectResponse(f"{frontend_url}/dashboard?tiktok=error")

    user_uuid = uuid.UUID(user_id_str)
    account = db.execute(
        select(TikTokAccount).where(TikTokAccount.user_id == user_uuid)
    ).scalar_one_or_none()

    expires_at = tiktok_service.token_expiry_from_response(token_data["expires_in"])
    refresh_expires_at = tiktok_service.token_expiry_from_response(token_data.get("refresh_expires_in", 3600 * 24 * 30))

    if account is None:
        account = TikTokAccount(
            user_id=user_uuid,
            open_id=token_data["open_id"],
            access_token=access_token,
            refresh_token=token_data["refresh_token"],
            access_token_expires_at=expires_at,
            refresh_token_expires_at=refresh_expires_at,
            scope=token_data.get("scope", ""),
            creator_username=creator.get("creator_username"),
        )
        db.add(account)
    else:
        account.open_id = token_data["open_id"]
        account.access_token = access_token
        account.refresh_token = token_data["refresh_token"]
        account.access_token_expires_at = expires_at
        account.refresh_token_expires_at = refresh_expires_at
        account.scope = token_data.get("scope", "")
        account.creator_username = creator.get("creator_username")
    db.commit()

    return RedirectResponse(f"{frontend_url}/dashboard?tiktok=connected")


@router.post("/disconnect", status_code=status.HTTP_204_NO_CONTENT)
def tiktok_disconnect(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    account = db.execute(
        select(TikTokAccount).where(TikTokAccount.user_id == current_user.id)
    ).scalar_one_or_none()
    if account is not None:
        db.delete(account)
        db.commit()


@router.get("/creator-info", response_model=TikTokCreatorInfo)
def tiktok_creator_info(
    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> TikTokCreatorInfo:
    """Must be queried fresh before every publish per TikTok's own
    guidelines — `privacy_level_options` varies per creator and must be
    shown to the user as a real choice, never hardcoded.
    """
    account = db.execute(
        select(TikTokAccount).where(TikTokAccount.user_id == current_user.id)
    ).scalar_one_or_none()
    if account is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="لم يتم ربط حساب TikTok بعد.")

    access_token = _get_valid_access_token(db, account)
    data = tiktok_service.query_creator_info(access_token)
    return TikTokCreatorInfo(
        creator_username=data.get("creator_username"),
        creator_nickname=data.get("creator_nickname"),
        creator_avatar_url=data.get("creator_avatar_url"),
        privacy_level_options=data.get("privacy_level_options", []),
        max_video_post_duration_sec=data.get("max_video_post_duration_sec"),
        comment_disabled=data.get("comment_disabled", False),
        duet_disabled=data.get("duet_disabled", False),
        stitch_disabled=data.get("stitch_disabled", False),
    )


@router.get("/public/{signed_token}")
def public_video_for_tiktok_pull(signed_token: str, db: Session = Depends(get_db)) -> FileResponse:
    """The unauthenticated, signed, time-limited URL that TikTok's own
    servers fetch the processed 60 FPS file from (PULL_FROM_URL). Nothing
    is re-encoded or re-compressed here — this serves the exact file our
    FFmpeg pipeline produced.
    """
    task_id_str = verify_public_video_token(signed_token)
    if task_id_str is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Link expired or invalid.")
    task = db.get(ProcessingTask, uuid.UUID(task_id_str))
    if task is None or task.status != TaskStatus.COMPLETED or not task.output_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not available.")
    return FileResponse(task.output_path, media_type="video/mp4")


@router.post("/publish/{task_id}", response_model=TikTokPublishResponse)
def publish_to_tiktok(
    task_id: uuid.UUID,
    payload: TikTokPublishRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TikTokPublishResponse:
    if not settings.PUBLIC_BASE_URL:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="PUBLIC_BASE_URL غير مُعد على الخادم — مطلوب لتوليد رابط عام يسحب منه TikTok الفيديو.",
        )

    if not payload.music_usage_confirmed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="يجب الموافقة على تأكيد استخدام الموسيقى الخاص بـ TikTok قبل النشر.",
        )

    task = db.get(ProcessingTask, task_id)
    if task is None or task.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    if task.status != TaskStatus.COMPLETED or not task.output_path:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="الفيديو لم تكتمل معالجته بعد.")

    account = db.execute(
        select(TikTokAccount).where(TikTokAccount.user_id == current_user.id)
    ).scalar_one_or_none()
    if account is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="لم يتم ربط حساب TikTok بعد.")

    access_token = _get_valid_access_token(db, account)

    # Re-query creator info immediately before publishing (never trust
    # client-cached values) to enforce TikTok's own per-creator rules:
    # allowed privacy levels, max duration, and forced-disabled interactions.
    creator = tiktok_service.query_creator_info(access_token)
    allowed_privacy = creator.get("privacy_level_options", [])
    if allowed_privacy and payload.privacy_level not in allowed_privacy:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="مستوى الخصوصية المختار غير متاح لهذا الحساب.",
        )

    max_duration = creator.get("max_video_post_duration_sec")
    if max_duration and task.duration_seconds and task.duration_seconds > max_duration:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"مدة الفيديو تتجاوز الحد المسموح به لهذا الحساب ({max_duration} ثانية).",
        )

    if payload.is_branded_content and payload.privacy_level == "SELF_ONLY":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="لا يمكن أن تكون خصوصية المحتوى التجاري (Branded Content) خاصة (SELF_ONLY).",
        )

    # TikTok-side settings always win over whatever the client sent.
    disable_comment = payload.disable_comment or creator.get("comment_disabled", False)
    disable_duet = payload.disable_duet or creator.get("duet_disabled", False)
    disable_stitch = payload.disable_stitch or creator.get("stitch_disabled", False)

    signed = sign_public_video_token(str(task.id))
    public_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/tiktok/public/{signed}"

    job = PublishJob(
        task_id=task.id,
        platform=PublishPlatform.TIKTOK,
        status=PublishStatus.RUNNING,
        caption=payload.title,
    )
    db.add(job)
    db.commit()

    try:
        publish_id = tiktok_service.init_direct_post_from_url(
            access_token,
            video_url=public_url,
            title=payload.title,
            privacy_level=payload.privacy_level,
            disable_comment=disable_comment,
            disable_duet=disable_duet,
            disable_stitch=disable_stitch,
            is_your_brand=payload.is_your_brand,
            is_branded_content=payload.is_branded_content,
        )
    except Exception as exc:
        job.status = PublishStatus.FAILED
        job.error_message = str(exc)[:1000]
        db.commit()
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"فشل النشر إلى TikTok: {exc}") from exc

    job.external_reference = publish_id
    db.commit()

    return TikTokPublishResponse(publish_id=publish_id)


@router.get("/publish/{publish_id}/status", response_model=TikTokPublishStatus)
def tiktok_publish_status(
    publish_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> TikTokPublishStatus:
    account = db.execute(
        select(TikTokAccount).where(TikTokAccount.user_id == current_user.id)
    ).scalar_one_or_none()
    if account is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="لم يتم ربط حساب TikTok بعد.")

    access_token = _get_valid_access_token(db, account)
    data = tiktok_service.get_publish_status(access_token, publish_id)
    tiktok_status = data.get("status", "UNKNOWN")

    # Persist the resolved outcome on our own PublishJob record, and — once
    # TikTok confirms the publish succeeded — purge the processed video
    # from our disk immediately rather than waiting for the periodic
    # cleanup pass, since TikTok itself now hosts the published copy.
    job = db.execute(
        select(PublishJob).where(
            PublishJob.external_reference == publish_id, PublishJob.platform == PublishPlatform.TIKTOK
        )
    ).scalar_one_or_none()
    if job is not None:
        if tiktok_status == "PUBLISH_COMPLETE" and job.status != PublishStatus.SUCCESS:
            job.status = PublishStatus.SUCCESS
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
            purge_task_output_if_eligible(db, job.task_id)
        elif tiktok_status == "FAILED" and job.status != PublishStatus.FAILED:
            job.status = PublishStatus.FAILED
            job.error_message = data.get("fail_reason")
            job.completed_at = datetime.now(timezone.utc)
            db.commit()

    return TikTokPublishStatus(status=tiktok_status, fail_reason=data.get("fail_reason"))
