# FrameBoost

Real 60 FPS video processing (FFmpeg motion interpolation) with direct
publishing to TikTok and Telegram.

## Structure

- `backend/` — FastAPI + FFmpeg processing engine, auth, admin API.
- `frontend/` — customer-facing React app.
- `admin-frontend/` — separate admin portal app (own domain, own deploy).

Each has its own `.env.example` — copy to `.env` and fill in before running.

## Local development

```bash
# backend
cd backend
python -m venv .venv && .venv/Scripts/activate  # or source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload

# frontend (in another terminal)
cd frontend
npm install
npm run dev

# admin-frontend (in another terminal)
cd admin-frontend
npm install
npm run dev
```

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) — backend on a container host
(Railway/Render/VPS), `frontend/` and `admin-frontend/` as two separate
Vercel projects.
