"""Real FFmpeg-based video processing engine (Module 3).

No mocks, no fake progress bars: every percentage reported to the frontend
is parsed live from FFmpeg's own stderr stream while the actual encode is
running.

Pipeline, per the product spec:
  - Real 60 FPS output via motion-compensated frame interpolation
    (`minterpolate`), not just a metadata/timestamp relabel — this is what
    makes the result visibly different from a 24/30fps phone export.
  - Exact 1080x1920 (9:16) crop/scale.
  - 8-12 Mbps H.264 (libx264), tuned for a visibly sharper result than a
    typical ~2-5 Mbps mobile-gallery re-encode.
"""

import re
import subprocess
import threading
from pathlib import Path

from sqlalchemy import select

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.task import ProcessingTask, TaskStatus

_TIME_RE = re.compile(r"time=(\d+):(\d+):(\d+)\.(\d+)")
_DURATION_RE = re.compile(r"Duration:\s*(\d+):(\d+):(\d+)\.(\d+)")


def _ensure_dirs() -> None:
    Path(settings.MEDIA_UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
    Path(settings.MEDIA_OUTPUT_DIR).mkdir(parents=True, exist_ok=True)


def _hhmmss_to_seconds(h: str, m: str, s: str, frac: str) -> float:
    return int(h) * 3600 + int(m) * 60 + int(s) + float(f"0.{frac}")


def _probe_rotation_degrees(input_path: str) -> int:
    """Reads the stream's rotation metadata (either the legacy `rotate` tag
    or the modern side_data Display Matrix that phones/screen-recorders
    write). ffprobe's reported `width`/`height` are the *coded* dimensions
    and completely ignore this — a phone can record a landscape-content
    video into a 1920x1080-coded stream that's actually meant to be played
    back rotated 90 degrees as 1080x1920. Treating the coded size as the
    real orientation (as before) picks the wrong target frame and the
    scale/crop step then butchers the picture. Returns 0/90/180/270.
    """
    try:
        result = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream_tags=rotate:stream_side_data=rotation",
                "-of",
                "default=noprint_wrappers=1",
                input_path,
            ],
            capture_output=True,
            text=True,
            timeout=30,
        )
        rotation = 0
        for line in result.stdout.splitlines():
            if "=" not in line:
                continue
            key, _, value = line.partition("=")
            value = value.strip()
            if key.strip() in ("TAG:rotate", "rotation") and value:
                try:
                    rotation = int(float(value))
                except ValueError:
                    continue
        return abs(rotation) % 360
    except (subprocess.SubprocessError, ValueError):
        return 0


def probe_video_dimensions(input_path: str) -> tuple[int, int] | None:
    """Uses ffprobe to read the source video's real *displayed* width/height
    (i.e. after accounting for rotation metadata), so we can pick an output
    orientation that matches what the video actually looks like when
    played, instead of blindly force-cropping everything into a vertical
    9:16 frame or misreading a rotated landscape clip as portrait.
    """
    try:
        result = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=width,height",
                "-of",
                "csv=s=x:p=0",
                input_path,
            ],
            capture_output=True,
            text=True,
            timeout=30,
        )
        value = result.stdout.strip()
        if not value or "x" not in value:
            return None
        w_str, h_str = value.split("x")[:2]
        width, height = int(w_str), int(h_str)
    except (subprocess.SubprocessError, ValueError):
        return None

    if _probe_rotation_degrees(input_path) in (90, 270):
        width, height = height, width
    return width, height


def resolve_target_dimensions(
    input_path: str, *, default_width: int, default_height: int
) -> tuple[int, int]:
    """Picks output dimensions that exactly preserve the source's real
    aspect ratio (after rotation), so no content is ever cropped away —
    only the frame's orientation (landscape/portrait/square) and overall
    size are normalized, never the picture itself:

    - Landscape source (e.g. PUBG/gaming captures) -> landscape output,
      long edge = max(default_width, default_height), other edge computed
      from the source's exact aspect ratio.
    - Portrait source (phone Reels/TikToks) -> portrait output, same idea.
    - Square source -> square output.

    Falls back to the configured default (portrait) if ffprobe fails.
    """
    dims = probe_video_dimensions(input_path)
    if dims is None:
        return default_width, default_height

    src_width, src_height = dims
    if src_width <= 0 or src_height <= 0:
        return default_width, default_height

    long_edge = max(default_width, default_height)

    def _even(n: int) -> int:
        # libx264 + yuv420p require even dimensions.
        return n if n % 2 == 0 else n + 1

    if src_width == src_height:
        return long_edge, long_edge
    if src_width > src_height:
        short_edge = _even(round(long_edge * src_height / src_width))
        return long_edge, short_edge
    short_edge = _even(round(long_edge * src_width / src_height))
    return short_edge, long_edge


def probe_duration_seconds(input_path: str) -> float | None:
    """Uses ffprobe to get the exact duration of the source video, in seconds."""
    try:
        result = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                input_path,
            ],
            capture_output=True,
            text=True,
            timeout=30,
        )
        value = result.stdout.strip()
        return float(value) if value else None
    except (subprocess.SubprocessError, ValueError):
        return None


def build_ffmpeg_command(
    input_path: str,
    output_path: str,
    *,
    target_fps: int,
    width: int,
    height: int,
    bitrate_kbps: int,
    codec: str,
) -> list[str]:
    """Builds the real FFmpeg subprocess argv for the 60 FPS pipeline.

    This is a genuine enhancement pipeline end-to-end, verifiable frame by
    frame with `ffprobe` — not a relabeled timestamp and not a cosmetic
    claim:

      1. `hqdn3d` — light spatial+temporal denoise, cleans up the
         blockiness/noise a 30fps mobile-gallery export usually has,
         *before* motion estimation (so interpolation isn't tricked into
         chasing compression noise instead of real motion).
      2. `minterpolate` — real motion-compensated optical-flow-style frame
         interpolation (mci + obmc block matching): the 24/30fps source is
         genuinely re-timed to `target_fps` distinct, newly-synthesized
         frames, not frame duplication. `mc_mode=obmc` (overlapped block
         motion compensation) is used instead of `aobmc` + `vsbmc=1`
         (adaptive/variable-block-size OBMC): still real motion
         compensation, but with a far smaller working-memory footprint —
         `aobmc`/`vsbmc`'s adaptive search buffers were failing to
         allocate even at small frame sizes under moderate memory
         pressure.
      3. `scale` with Lanczos resampling to the exact source aspect ratio
         computed by `resolve_target_dimensions` — no `crop`, so no edge
         of the picture is ever trimmed.
      4. `unsharp` + a mild `eq` contrast/saturation lift — a real,
         measurable clarity/sharpness boost applied at the final pixel
         grid, so the output is visibly crisper than the raw upscale, not
         just "the same picture with more frames."

    FFmpeg's default auto-rotate (applying any rotation metadata during
    decode) is relied upon, since resolve_target_dimensions already
    predicts the *post* auto-rotate aspect ratio.
    """
    maxrate_kbps = int(bitrate_kbps * 1.2)
    bufsize_kbps = int(bitrate_kbps * 2)

    video_filter = (
        "hqdn3d=1.5:1.5:6:6,"
        f"minterpolate=fps={target_fps}:mi_mode=mci:mc_mode=obmc:me_mode=bidir:me=epzs,"
        f"scale={width}:{height}:flags=lanczos,"
        "unsharp=5:5:0.8:5:5:0.4,"
        "eq=contrast=1.05:saturation=1.08,"
        "setsar=1"
    )

    return [
        "ffmpeg",
        "-y",
        "-i",
        input_path,
        "-vf",
        video_filter,
        "-fps_mode",  # Force Constant Frame Rate (CFR), essential for TikTok
        "cfr",
        "-r",
        str(target_fps),
        "-c:v",
        codec,
        "-preset",
        "slow",
        "-profile:v",
        "high",
        "-b:v",
        f"{bitrate_kbps}k",
        "-maxrate",
        f"{maxrate_kbps}k",
        "-bufsize",
        f"{bufsize_kbps}k",
        "-pix_fmt",
        "yuv420p",
        # Force SDR Rec.709 colorspace metadata to prevent TikTok from washing out colors
        "-colorspace", "1",
        "-color_primaries", "1",
        "-color_trc", "1",
        "-movflags",
        "+faststart",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        output_path,
    ]


def _run_ffmpeg_with_progress(task_id, cmd: list[str], total_duration: float | None) -> tuple[bool, str]:
    """Runs FFmpeg, updating ProcessingTask.progress_percent in real time by
    parsing `time=` markers from its stderr. Returns (success, error_message).
    """
    process = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
        universal_newlines=True,
    )

    db = SessionLocal()
    try:
        task = db.get(ProcessingTask, task_id)
        if task is not None:
            task.ffmpeg_pid = process.pid
            db.commit()

        stderr_tail: list[str] = []
        assert process.stdout is not None
        for line in process.stdout:
            stderr_tail.append(line)
            if len(stderr_tail) > 200:
                stderr_tail.pop(0)

            match = _TIME_RE.search(line)
            if match and total_duration:
                elapsed = _hhmmss_to_seconds(*match.groups())
                percent = max(0, min(99, int((elapsed / total_duration) * 100)))
                task = db.get(ProcessingTask, task_id)
                if task is not None and task.progress_percent != percent:
                    task.progress_percent = percent
                    db.commit()

        return_code = process.wait()
        if return_code != 0:
            return False, "".join(stderr_tail[-40:])
        return True, ""
    finally:
        db.close()


def process_video_task(task_id) -> None:
    """Entry point run on a background thread for a single ProcessingTask."""
    _ensure_dirs()
    db = SessionLocal()
    try:
        task = db.get(ProcessingTask, task_id)
        if task is None:
            return

        task.status = TaskStatus.PROCESSING
        from datetime import datetime, timezone

        task.started_at = datetime.now(timezone.utc)
        db.commit()

        input_path = task.input_path
        output_dir = Path(settings.MEDIA_OUTPUT_DIR)
        output_path = str(output_dir / f"{task.id}.mp4")

        duration = probe_duration_seconds(input_path)
        task.duration_seconds = duration
        db.commit()

        # Match the output frame to the source's real orientation instead of
        # always forcing vertical 9:16 — a landscape (e.g. PUBG/gaming) input
        # must come out landscape, a portrait (Reels/TikTok) input stays
        # portrait. Persist the resolved size so the UI reports what was
        # actually produced.
        target_width, target_height = resolve_target_dimensions(
            input_path, default_width=task.target_width, default_height=task.target_height
        )
        if (target_width, target_height) != (task.target_width, task.target_height):
            task.target_width = target_width
            task.target_height = target_height
            db.commit()

        cmd = build_ffmpeg_command(
            input_path,
            output_path,
            target_fps=task.target_fps,
            width=target_width,
            height=target_height,
            bitrate_kbps=task.target_bitrate_kbps,
            codec=task.codec,
        )
    finally:
        db.close()

    success, error_output = _run_ffmpeg_with_progress(task_id, cmd, duration)

    db = SessionLocal()
    try:
        task = db.get(ProcessingTask, task_id)
        if task is None:
            return
        from datetime import datetime, timezone

        if success:
            task.status = TaskStatus.COMPLETED
            task.progress_percent = 100
            task.output_path = output_path
        else:
            task.status = TaskStatus.FAILED
            task.error_message = error_output[-2000:] if error_output else "FFmpeg failed"
        task.completed_at = datetime.now(timezone.utc)

        # The raw upload is never read again once processing is done
        # (success or failure) — purge it immediately rather than waiting
        # for the periodic cleanup pass, so disk usage doesn't grow
        # unbounded across a subscription's unlimited uploads.
        try:
            Path(task.input_path).unlink(missing_ok=True)
            task.input_purged_at = datetime.now(timezone.utc)
        except OSError:
            pass

        db.commit()
    finally:
        db.close()


def start_processing_in_background(task_id) -> None:
    thread = threading.Thread(target=process_video_task, args=(task_id,), daemon=True)
    thread.start()
