# EKJAM

A premium examination ecosystem built on the Examify repository. The frontend is Next.js; the backend is FastAPI with SQLAlchemy.

## Run locally

```bash
# API
cd backend
python -m venv ../.venv
../.venv/bin/pip install -r requirements.txt
../.venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000

# Frontend (in another terminal)
cd frontend
npm install
npm run dev -- --hostname 0.0.0.0 --port 3000
```

The Next.js rewrite proxies `/api/*` to `API_URL` (defaults to `http://localhost:8000`), keeping the session cookie first-party. API docs: `http://localhost:8000/docs`.

Run backend tests with `../.venv/bin/pytest` from `backend`, and a frontend production check with `npm run build` from `frontend`.

## Implemented experience

- Cinematic EKJAM landing page with original architectural artwork, responsive navigation, editorial sections, examination/template previews, Arena, and final CTA.
- Detailed registration and editable academic profiles: full name, class/year, institute, optional bio and unique username, plus an optional JPG/PNG/WebP avatar (center-cropped to 512 × 512, server limit 1 MB).
- Registration, email verification, login/logout, password visibility, validation, password strength, and loading/error states.
- Student overview with real collection/attempt metrics and score trends.
- Examination explorer with search, sorting, grid/list views, pagination, details, and attempt configuration.
- Question Bank with validated JSON import and manual MCQ/text/numeric question creation.
- Examination runner with timer, question palette, flagging, autosave, keyboard navigation, confirmation, automatic submission, results, review, download, and share.
- Performance history, public template previews, anonymous server-scored leaderboard, profile, settings, and legal pages.
- Public aggregate `/api/stats`, current-user `/api/me`, current-user `/api/profile` (GET/PUT), and anonymous `/api/leaderboard` endpoints. Profiles are stored separately from `users`; existing accounts without a profile can complete them at `/profile/edit`.

## Deliberate integration boundaries

Template and competition cards are labelled **design previews**; they are not presented as live inventory, events, or rankings. Dashboard analytics use real API data and show an integration state when a metric is unavailable.

The current backend does not yet implement Google OAuth, password reset, public examination inventory, advanced examination visibility/scheduling, teacher/admin/moderation roles, topic-level analytics, or competition timestamps. Those areas should be connected to their respective APIs rather than filled with fabricated data.

## Deploy

1. Create a Neon database and copy the pooled connection string.
2. Deploy `backend` as a Render web service with `uvicorn main:app --host 0.0.0.0 --port $PORT` and the environment variables from `backend/.env.example`.
3. Deploy `frontend` on Vercel with `API_URL=https://<service>.onrender.com` (no trailing slash).
4. Set Render `FRONTEND_URL` to the Vercel URL and redeploy.
