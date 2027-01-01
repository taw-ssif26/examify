# EKJAM

EKJAM is a full-stack examination platform with a Next.js frontend, FastAPI/SQLAlchemy API, Neon-compatible PostgreSQL schema, role-based teacher/admin controls, live catalogs, competitions, analytics, and production deployment templates.

## Included system

- Email/password registration and verification, login/logout, Google OAuth, and expiring password-reset links.
- Secure HTTP-only sessions, session rotation/revocation, Argon2 password hashes, signed tokens, same-origin API proxying, and production security headers.
- Student, teacher, admin, and super-admin roles with fail-closed authorization and an auditable super-admin bootstrap.
- Validated MCQ, text, and numeric questions; private collections; public examinations; templates; scheduled competitions; registration; and server-side scoring.
- Timed attempts with authoritative deadlines, autosave recovery, duplicate-submit protection, late-answer rejection, results, review, download, and sharing.
- Anonymous aggregate leaderboards (all-time, weekly, monthly), topic accuracy, score trends, timing analytics, and examination history.
- Academic profiles, avatars, field-level public-profile privacy, public aggregate profiles, and object-storage support.
- Dark/light/system themes, scalable interface text, reduced motion, keyboard-accessible dialogs, and responsive navigation.
- Admin user/profile/session/role/content/attempt/settings controls, paginated directories, audit logs, health checks, structured request logs, and maintenance mode.
- Database-backed production rate limiting, proactive expiration sweeps, Alembic migrations, CI, and Render/Vercel configuration.

## Flexible exam builder

Every collection can carry an optional `exam_config` object. The Question Bank UI exposes the same controls, and private exam setup can override them for the owner. Public attempts use the creator's saved configuration; non-owners cannot override it through the API.

```json
{
  "mode": "sequential",
  "timing": "question",
  "batch_minutes": 30,
  "question_seconds": 60,
  "question_order": "serial",
  "option_order": "original",
  "count": 0,
  "answer_mode": "editable",
  "feedback": "immediate",
  "negative_marking": true
}
```

- `mode`: `sequential` shows one question and advances after each submission; `batch` shows all selected questions together with one final submission; `one_and_all` keeps both interactive views in one fixed attempt—a question-by-question runner and a scrolling all-questions page—with shared answers/checks and one final exam submission; `classic` preserves one-question navigation with a final submission.
- `timing`: `none`, one `batch` timer, or per-question `question` timers. Batch timing uses `batch_minutes`; question timing uses `question_seconds` (1–3600 seconds).
- `count`: `0` includes every uploaded question; a positive value selects a subset. `question_order` and `option_order` independently control serial/random ordering.
- `answer_mode`: `editable`, `lock_on_submit`, or `lock_on_answer`. The last option locks an MCQ immediately after its first selection; text and numeric answers lock at submission.
- `feedback`: `final` reveals answers in the result review. `immediate` reveals feedback only after a question is checked/submitted; unsubmitted questions never expose answers.
- `negative_marking`: enables or disables negative marking for the attempt. Each question's existing `negative_marks` value controls its penalty when enabled.
- Questions may include an optional `reference` (for example, `CTG Board 26`), plus per-question `time_seconds` and `answer_mode` overrides.

The resolved configuration and progress are snapshotted on each attempt, so editing a collection does not change an active exam. Migration `002_flexible_exams` additively upgrades databases already at `001_production_schema`.

## Local development

Requirements: Python 3.13 and Node.js 22 (or a compatible Node 20+ release).

```bash
# From the repository root
python -m venv .venv
.venv/bin/pip install -r backend/requirements-dev.txt

# Initialize or migrate the local SQLite schema
cd backend
DATABASE_URL=sqlite:///dev.db APP_ENV=development ../.venv/bin/alembic upgrade head
DATABASE_URL=sqlite:///dev.db APP_ENV=development ../.venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000
```

In another terminal:

```bash
cd frontend
npm ci
API_URL=http://localhost:8000 npm run dev -- --hostname 0.0.0.0 --port 3000
```

The Next.js rewrite proxies `/api/*` to the API, keeping the session cookie first-party. API docs are available at `http://localhost:8000/docs` in local development. Local verification and password-reset links are printed in the API terminal; production uses Brevo.

## Tests and checks

```bash
cd backend
../.venv/bin/pytest -q
DATABASE_URL=sqlite:////tmp/ekjam-migration.db APP_ENV=development ../.venv/bin/alembic upgrade head

cd ../frontend
npm run build
npm audit --omit=dev
```

The backend suite includes authorization, scoring, timer, concurrency, account recovery, publishing, competition, analytics, privacy, pagination, OAuth configuration, and migration-safety regressions. The GitHub Actions workflow runs backend tests, a fresh migration, the frontend production build, and npm audit.

## Public question-bank CSV import

After applying the migrations, import the included upload from `backend`:

```bash
../.venv/bin/python import_questions.py
```

The whole upload is treated as one bank-level **Medical Admission** collection; the CSV has no per-row exam-name or provenance column, so the importer does not infer them. Valid, classified MCQs become public. Malformed rows, missing metadata or years, and explicit extraction placeholders remain in the admin review queue. The import is idempotent per CSV row and reconciles rows owned by the importer without overwriting explicit moderator decisions. Repeat the command after correcting the upload or applying a new importer version; it will not duplicate existing rows.

## Roles and permissions

| Role | Capabilities |
|---|---|
| `student` | Manage private collections/attempts, participate in published exams and competitions, view own analytics/profile. |
| `teacher` | Everything a student can do, plus publish public exams/templates/competitions and use Teacher Studio. |
| `admin` | Manage users, profiles, sessions, content, attempts, and platform settings; cannot assign roles. |
| `super_admin` | All admin capabilities plus role assignment, including teacher/admin/super-admin, with final-super-admin protection. |

Public registration always creates a student. Staff access requires a verified account. Role changes and privileged actions are written to `admin_audit`.

## Production deployment: Neon + Render + Vercel

No live deployment is performed by the local build. Use a staging environment first, then promote after the checks below.

### 1. Neon database

1. Create a Neon project and copy its pooled PostgreSQL connection string.
2. Set `DATABASE_URL` to that string. Do not commit it.
3. From `backend`, run the migration against the intended database:

```bash
export DATABASE_URL='your-neon-pooled-connection-string'
export APP_ENV=production
export SECRET_KEY='a-generated-32-byte-secret'
export FRONTEND_URL='https://your-app.vercel.app'
export API_PUBLIC_URL='https://your-api.onrender.com'
../.venv/bin/alembic upgrade head
```

The migration is additive and preserves existing EKJAM rows. It creates missing tables and adds missing production columns with safe defaults. Production startup uses `EKJAM_SKIP_CREATE_ALL=1`; it does not silently create schema. Downgrade deliberately refuses populated databases before issuing destructive DDL; restore from a backup rather than downgrading live data.

### 2. Render API

Use the included `render.yaml` blueprint or create a Python web service with:

- Root directory: `backend`
- Build: `pip install -r requirements.txt`
- Start: `alembic upgrade head && uvicorn main:app --host 0.0.0.0 --port $PORT`
- `APP_ENV=production`
- `EKJAM_SKIP_CREATE_ALL=1`

Copy every value needed from `backend/.env.example` into Render environment variables. At minimum set `DATABASE_URL`, `SECRET_KEY`, `FRONTEND_URL`, `API_PUBLIC_URL`, `BREVO_API_KEY`, and `SENDER_EMAIL`. Google OAuth and S3-compatible storage are optional until their providers are configured.

### 3. Vercel frontend

1. Import the repository into Vercel with root directory `frontend`.
2. Set `API_URL` to the Render API origin, without a trailing slash.
3. Deploy using `npm run build` (the included `frontend/vercel.json` supplies the Next.js settings).
4. Set the Render `FRONTEND_URL` to the resulting Vercel HTTPS URL and redeploy the API if needed.

The same-origin `/api` rewrite avoids cross-site cookie problems. Vercel receives HSTS; local Arena previews deliberately do not receive frame-blocking headers.

### 4. Google OAuth

In Google Cloud Console, create OAuth client credentials and configure:

- Authorized redirect URI: `https://<vercel-url>/api/auth/google/callback`
- Authorized JavaScript origin: `https://<vercel-url>`

Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` on Render. The redirect must use the Vercel frontend origin: the Next.js `/api` rewrite then returns the session cookie on the frontend host. Do not use a callback hosted only on the Render API domain, because its host-only cookie would not reach Vercel. The API uses signed short-lived state and only accepts a verified Google email identity.

### 5. Brevo email

Verify the sender in Brevo, create an API key, and set `BREVO_API_KEY` and `SENDER_EMAIL`. Registration, verification, and password recovery use the same transactional email path. Delivery failures are explicit and retryable for registration; recovery responses remain non-enumerating.

### 6. S3-compatible avatar storage

For object storage, set `S3_BUCKET`, `S3_PUBLIC_URL`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and optionally `S3_ENDPOINT_URL`/`S3_REGION`. The bucket/public CDN must serve the uploaded avatar keys. Images are signature-checked, size-limited, and stored under owner-specific keys. Local development retains the validated data-URL fallback.

### 7. Bootstrap the first super admin

Public registration cannot choose a role. Register and verify an account first, then inspect and promote that existing account manually:

```bash
cd backend
export DATABASE_URL='your-neon-pooled-connection-string'
export SECRET_KEY='the-same-secret-as-the-api'
export APP_ENV=production
export FRONTEND_URL='https://your-app.vercel.app'

../.venv/bin/python bootstrap_super_admin.py --inspect-schema
../.venv/bin/python bootstrap_super_admin.py --email you@example.com --confirm
```

Inspection prints table/column names only and never changes schema. Promotion requires an existing verified account and `--confirm`.

## Final staging checklist

1. Run `GET /api/health` and confirm the expected database/version.
2. Register and verify a student through the real email link.
3. Promote a verified account to teacher, publish a private/public exam, and start an attempt.
4. Schedule a competition, register a second student, and verify deadline enforcement.
5. Test Google sign-in and password reset in staging; confirm old sessions are revoked.
6. Upload an avatar and confirm the object-storage URL loads.
7. Check admin pagination, audit events, maintenance mode, and the final-super-admin safeguard.
8. Run a Neon load/concurrency test and verify Brevo/Google/S3 delivery before public launch.

## API overview

- Accounts: `/api/register`, `/api/login`, `/api/logout`, `/api/me`, `/api/profile`
- Recovery/OAuth: `/api/auth/google/start`, `/api/auth/google/callback`, `/api/auth/forgot-password`, `/api/auth/reset-password`
- Content: `/api/collections`, `/api/collections/{id}`, `/api/exams`, `/api/templates`, `/api/competitions`
- Attempts: `/api/attempts`, `/api/attempts/{id}`, `/api/attempts/{id}/answer`, `/api/attempts/{id}/questions/{index}/submit`, `/api/attempts/{id}/submit`
- Analytics/ranking: `/api/analytics`, `/api/leaderboard?period=all|weekly|monthly`, `/api/stats`
- Teacher/admin: `/api/teacher/*`, `/api/admin/*`
- Operations: `/api/health`, `/api/admin/health`

## Audit artifacts

`AUDIT_REPORT.md` preserves the original isolated audit findings. `AUDIT_PROGRESS.md` records implementation checkpoints. The current implementation is locally verified; live Neon, Brevo, Google, S3, Render, and Vercel behavior still requires the staging checks above.
