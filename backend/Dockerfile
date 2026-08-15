FROM python:3.11-slim

# ffmpeg/ffprobe are required by app/services/video_service.py (real 60 FPS
# encode pipeline) — not available on serverless platforms like Vercel,
# which is exactly why this backend needs a real container host (Railway,
# Render, Fly.io, a VPS, etc.) instead.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Persisted processed videos/uploads live here (see MEDIA_UPLOAD_DIR /
# MEDIA_OUTPUT_DIR in app/core/config.py). Mount a volume here on hosts that
# support it so files survive redeploys.
RUN mkdir -p storage/uploads storage/outputs

EXPOSE 8000

# $PORT is set automatically by Railway/Render; defaults to 8000 for local
# `docker run` / other hosts.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
