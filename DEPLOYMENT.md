# Deployment

This project is three separate deployments that never share a build or a domain:

1. **`backend/`** — FastAPI + FFmpeg. **Cannot run on Vercel** (serverless
   functions are stateless/time-limited and have no FFmpeg binary or
   persistent disk — this backend uses background threads, subprocess
   FFmpeg, and local disk storage). Deploy it to a real container host:
   Railway, Render, Fly.io, or any VPS that can run the included
   `backend/Dockerfile`.
2. **`frontend/`** — the customer app. Deploy as its own Vercel project.
3. **`admin-frontend/`** — the admin portal. Deploy as its own, separate
   Vercel project (different domain, different build) — never combine it
   with `frontend/`.

## 1. Backend (Railway/Render/any Docker host)

- Point the host at `backend/` with `backend/Dockerfile` (both Railway and
  Render auto-detect a `Dockerfile`).
- Set every variable from `backend/.env.example` in the host's environment
  settings (never commit a real `.env`). At minimum: `DATABASE_URL`,
  `JWT_SECRET_KEY`, `ADMIN_JWT_SECRET_KEY`, `ADMIN_PORTAL_SECRET`,
  `TELEGRAM_BOT_TOKEN`.
- Set `CORS_ALLOWED_ORIGINS` to the deployed `frontend/` Vercel URL, and
  `ADMIN_CORS_ALLOWED_ORIGINS` to the deployed `admin-frontend/` Vercel URL
  (both full origins, e.g. `https://app.yourdomain.com`, no trailing slash).
- Optionally set `ADMIN_ALLOWED_IPS` to your own static IP once known.
- Attach a persistent volume at `/app/storage` if the host supports one, so
  `storage/uploads`/`storage/outputs` survive redeploys (not required —
  the app auto-purges outputs anyway — but avoids losing in-flight jobs on
  a redeploy).
- Note the backend's final public URL — you'll need it for both Vercel
  deployments below (e.g. `https://api.yourdomain.com`).

## 2. `frontend/` on Vercel

- New Vercel project → root directory `frontend/`. Framework preset "Vite"
  is auto-detected; `vercel.json` (already added) handles client-side
  routing (React Router) so refreshing `/dashboard` doesn't 404.
- Environment variable: `VITE_API_BASE_URL` = the backend's public URL from
  step 1 (e.g. `https://api.yourdomain.com`).

## 3. `admin-frontend/` on Vercel (separate project)

- New, separate Vercel project → root directory `admin-frontend/`.
- Environment variables:
  - `VITE_API_BASE_URL` = same backend URL as above.
  - `VITE_ADMIN_PORTAL_KEY` = must exactly match `ADMIN_PORTAL_SECRET` set
    on the backend.
- Do not link this project's domain anywhere from the customer app — its
  URL should stay unlisted.

## After first deploy

- Run `python -m scripts.create_admin` once against the production
  database (from a shell with the production `DATABASE_URL`, e.g. via
  `railway run` / `render shell` / SSH) to create the first admin login and
  create all tables (`Base.metadata.create_all`) — there is no separate
  migration step yet (see "Known gaps" below).

## Known gaps (not blockers for a first launch, but worth knowing)

- No Alembic migrations configured yet — schema changes after launch need
  manual SQL or a proper Alembic setup.
- No automated tests.
- Rate limiting is in-memory and only covers login — fine for a single
  backend instance, not for multiple.
- FIB payment integration was removed; Pro subscriptions are activated
  manually from the admin portal.
