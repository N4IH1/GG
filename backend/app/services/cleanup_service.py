"""Automatic storage cleanup for processed videos.

The product allows unlimited uploads for the length of a subscription, so
without cleanup the server's disk would grow without bound. Policy:

  1. The raw upload (`input_path`) is deleted immediately after processing
     finishes (success or failure) — see video_service.process_video_task.
     It is never read again once the output exists.
  2. The processed output (`output_path`) is purged from disk as soon as
     EITHER of these is true:
       a. it has at least one successful publish job (TikTok/Telegram) —
          the whole point of publishing is that the platform now hosts a
          copy, so keeping our own copy forever is unnecessary, or
       b. it has been sitting on disk longer than
          MEDIA_OUTPUT_RETENTION_HOURS (default 48h) — enough time for a
          user to download it manually even if they never publish.
     A task with a publish job that is still RUNNING is never purged
     mid-flight (TikTok's PULL_FROM_URL needs the file reachable for up to
     an hour), regardless of age.

This runs on a simple periodic background thread, consistent with the
existing FFmpeg background-processing pattern in this codebase (no extra
task-queue dependency needed for a single-instance deployment).
"""

import logging
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import select

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.task import ProcessingTask, PublishJob, PublishStatus, TaskStatus

logger = logging.getLogger(__name__)

_stop_event = threading.Event()


def run_cleanup_once() -> int:
    """Runs a single cleanup pass. Returns the number of output files purged."""
    purged = 0
    now = datetime.now(timezone.utc)
    retention = timedelta(hours=settings.MEDIA_OUTPUT_RETENTION_HOURS)

    db = SessionLocal()
    try:
        tasks = db.execute(
            select(ProcessingTask).where(
                ProcessingTask.status == TaskStatus.COMPLETED,
                ProcessingTask.output_path.is_not(None),
                ProcessingTask.output_purged_at.is_(None),
            )
        ).scalars().all()

        for task in tasks:
            jobs = db.execute(
                select(PublishJob).where(PublishJob.task_id == task.id)
            ).scalars().all()

            has_running_publish = any(j.status == PublishStatus.RUNNING for j in jobs)
            if has_running_publish:
                continue

            has_success_publish = any(j.status == PublishStatus.SUCCESS for j in jobs)
            is_old_enough = task.completed_at is not None and (now - task.completed_at) >= retention

            if not (has_success_publish or is_old_enough):
                continue

            try:
                Path(task.output_path).unlink(missing_ok=True)
            except OSError as exc:
                logger.warning("Failed to purge output for task %s: %s", task.id, exc)
                continue

            task.output_purged_at = now
            purged += 1

        db.commit()
    finally:
        db.close()

    return purged


def purge_task_output_if_eligible(db, task_id) -> bool:
    """Immediately purges a single task's output, used right after a
    publish is confirmed successful instead of waiting for the next
    periodic pass. Still respects the "never delete while a publish job is
    RUNNING" rule for any *other* in-flight platform (e.g. Telegram) on the
    same task.
    """
    task = db.get(ProcessingTask, task_id)
    if task is None or not task.output_path or task.output_purged_at is not None:
        return False

    jobs = db.execute(select(PublishJob).where(PublishJob.task_id == task_id)).scalars().all()
    if any(j.status == PublishStatus.RUNNING for j in jobs):
        return False

    try:
        Path(task.output_path).unlink(missing_ok=True)
    except OSError as exc:
        logger.warning("Failed to purge output for task %s: %s", task_id, exc)
        return False

    task.output_purged_at = datetime.now(timezone.utc)
    db.commit()
    return True


def _cleanup_loop() -> None:
    interval_seconds = max(60, settings.MEDIA_CLEANUP_INTERVAL_MINUTES * 60)
    while not _stop_event.is_set():
        try:
            purged = run_cleanup_once()
            if purged:
                logger.info("Storage cleanup: purged %d processed video(s) from disk.", purged)
        except Exception:  # noqa: BLE001 - never let the background loop die
            logger.exception("Storage cleanup pass failed.")
        _stop_event.wait(interval_seconds)


def start_cleanup_scheduler() -> None:
    thread = threading.Thread(target=_cleanup_loop, daemon=True)
    thread.start()
