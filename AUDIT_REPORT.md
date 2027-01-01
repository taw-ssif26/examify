# EKJAM audit and production-readiness report

> **Current status:** this document preserves the original isolated audit baseline. The full production implementation described in `README.md` now includes the previously missing features and infrastructure. Local verification is current; live provider/deployment verification remains a staging task.

**Audit date:** 31 December 2026
**Repository:** `examify` / `main`
**Scope:** isolated source, SQLite tests, local preview browser journeys, dependency scans, and synthetic performance measurements. No production database or production data was accessed.

## Current production-scope verification (31 December 2026)

- **53 backend regressions passed**, including flexible exam delivery (including `one_and_all`), timing/locking/feedback, ordering/subsets, the oldest-schema and previous-revision Alembic upgrades, data-preservation checks, and deadline-bounded analytics checks.
- **Next.js production build passed with 20 routes**.
- Current Chromium journeys passed for registration/verification, password reset/session revocation, public catalog, exam scoring, analytics, profile privacy, settings, admin pagination/settings, teacher publishing, and role restrictions. A temporary mocked Google provider verified the same-origin callback/cookie flow; live Google delivery remains unverified.
- Settled axe WCAG A/AA scans passed for the current anonymous, mobile, authenticated, admin, public-profile, exam-runner, dashboard, and teacher-studio routes tested.
- `npm audit --omit=dev` returned **0 vulnerabilities**; `pip-audit -r requirements.txt` returned **no known vulnerabilities**.
- The sections below are the original isolated audit baseline. Their historical inventory statements are superseded by `README.md` and `AUDIT_PROGRESS.md`; live Neon/PostgreSQL, Brevo, Google, S3, Render, Vercel, and multi-worker behavior remain unverified until staging tests are explicitly run.

## Readiness classification

# BASELINE AUDIT — PRODUCTION IMPLEMENTATION COMPLETE LOCALLY

The confirmed code defects repaired in this baseline audit are covered by regression tests and local verification. The subsequent implementation adds versioned migrations, proactive expiration, shared production rate limiting, pagination, OAuth, password recovery, object storage, live catalogs/competitions, teacher roles, analytics, public profiles, themes, and deployment/CI configuration. Live Neon/Brevo/Google/S3/Render/Vercel verification is still required before a public launch.

## Executive summary

- Inventoried the Next.js/React frontend, FastAPI/SQLAlchemy backend, schema, authentication, APIs, storage, integrations, deployment documentation, jobs, tests, preview data, dependencies, and security-sensitive paths.
- Mapped every frontend route to its backend consumers and smoke-tested the implemented workflows.
- Reproduced and repaired authorization, importer, numeric-scoring, email-delivery, timer, autosave, bootstrap, accessibility, and database-query defects.
- Added regression coverage for the repaired backend behavior, including a deterministic super-admin race.
- Verified the frontend with headless Chromium and axe; final scanned WCAG A/AA checks returned no violations.
- Reduced the synthetic database-heavy endpoint timings substantially without changing the public response contracts.

## 1. Inventory

| Area | What exists | Audit result |
|---|---|---|
| Frontend | Next.js 15.5.31, React/React DOM 19.3.1, Framer Motion 15.1.0, Lucide 1.98.0 | Production build works. No tracked frontend test or lint script. |
| Backend | FastAPI 0.170.8, SQLAlchemy 2.1.10, Pydantic 2.14.4, PyJWT 2.15.1, Argon2 25.1.0, HTTPX 0.29.0 | Runtime dependencies are now pinned in `backend/requirements.txt`; test dependencies are in `requirements-dev.txt`. |
| Database | SQLAlchemy models in `backend/main.py`; SQLite locally and PostgreSQL/Neon configuration | Tables: `users`, `user_roles`, `profiles`, `collections`, `attempts`, `admin_audit`, `site_settings`. `create_all` remains at normal startup; there is no Alembic/versioned migration history. |
| Authentication | Argon2 password hashes, signed JWTs, HTTP-only session cookie, session-version revocation | Owner checks and role boundaries exist. Staff access now also requires a verified account. |
| Roles | `student`, `admin`, `super_admin` in `user_roles` | Super admin alone changes roles. Regular admin manages profiles, sessions, content, attempts, and settings. |
| Storage | Academic profiles and avatars in Postgres/SQLite text; avatar data URLs are signature-checked and limited to 1 MB decoded | No object-storage integration is implemented. |
| Email | Brevo HTTP API integration; local development prints verification links | Missing production configuration and delivery failures now return explicit retryable errors. Live Brevo delivery was not tested. |
| Other integrations | No Google OAuth, password reset, object storage, or live competition API | These remain unimplemented/unverified, not silently represented as working. |
| Deployment | README instructions for Render backend and Vercel frontend | No tracked Render/Vercel configuration. `APP_ENV=production` now requires secret, public frontend URL, and email configuration. |
| Jobs | No scheduler or worker | Expired attempts are finalized on API reads; proactive expiration remains pending. |
| Tests | `backend/test_main.py`; temporary Playwright/axe browser checks | Backend regression suite expanded to 24 tests. Browser evidence is recorded below; no repeatable frontend test suite was added. |
| Mock/preview data | `frontend/lib/preview-data.js` | Template/competition cards are explicitly design previews, not live inventory. |
| Local data | `backend/dev.db` | Rechecked after cleanup: zero users, roles, profiles, collections, attempts, audit rows, and settings. |

## 2. Frontend route to backend map

| Frontend route | Backend consumers / behavior | Verification |
|---|---|---|
| `/` | `GET /api/stats`; local design previews | 200; live metrics and security headers checked. |
| `/login`, `/register` | `POST /api/register`, `POST /api/login`; verification token flow | Registration and verification/login completed in Chromium. |
| `/dashboard` | `GET /api/me`, `GET /api/home` | 200; real collection/attempt data path checked. |
| `/exams` | `GET /api/home`, `POST /api/attempts` | 200; private collection search/configuration and attempt start checked. |
| `/exam/[id]` | `GET /api/attempts/{id}`, `PUT /api/attempts/{id}/answer`, `POST /api/attempts/{id}/submit` | Active answers hidden; autosave, submit, review, download, and late-answer rejection checked. |
| `/question-bank` | `GET /api/home`, `POST /api/collections` | 200; valid JSON import checked; invalid imports covered by backend tests. |
| `/templates` | No live backend; `frontend/lib/preview-data.js` | 200; design-preview labeling retained. |
| `/leaderboard` | `GET /api/leaderboard`; local competition previews | 200; aggregate-only response contract tested. |
| `/performance` | `GET /api/home` (latest 20 attempts) | 200; topic/time analytics remain explicitly unavailable. |
| `/profile`, `/profile/edit` | `GET /api/me`, `GET/PUT /api/profile`, `GET /api/home` | 200; profile data path checked. |
| `/settings` | `GET /api/me`, `POST /api/logout`; browser-local motion preference | 200; read-only email label repaired. |
| `/admin` | `GET /api/me` plus admin overview/users/collections/attempts/audit/settings and their mutations | 200 page smoke test; student restriction and staff API permissions covered by tests. |
| `/privacy`, `/terms` | Static legal content | 200. |
| Error/loading/not-found states | Static Next.js states | Included in the 18-route production build. |

## 3. Confirmed findings and repairs

| ID | Severity | Reproduced evidence | Repair and regression evidence |
|---|---|---|---|
| A01 | Critical | Two simultaneous super-admin demotions returned `[200, 200]` and left **0 super admins**. | Added process serialization plus ordered Postgres `FOR UPDATE` locking. `test_concurrent_super_admin_demotions_keep_one` verifies `[200, 409]` and one remaining super admin. |
| A02 | High | An unverified user with an admin role row received `200` from `/api/admin/overview`. | Staff dependencies now require verified accounts; `/api/me` exposes a fail-closed student role for that state. Regression test passes. |
| A03 | High | Production registration returned success without a verification link when Brevo was unconfigured. | Added configuration preflight and synchronous delivery error handling. Missing configuration returns 503 without creating a user; delivery failure returns a retryable 503. Tests cover both. |
| A04 | High | A numeric answer such as `1e999999999` could raise `decimal.Overflow` and produce a server error during scoring. | Numeric inputs are bounded and finite; scoring uses guarded decimal arithmetic and treats invalid legacy values as incorrect. Import and legacy-row tests pass. |
| A05 | Medium | Blank titles, questions, answers, options, and accepted answers could be saved. | Added normalization and required-content validation, safe defaults, and empty-collection rejection. Regression tests pass. |
| A06 | Medium | An expired attempt remained `score: null` in `/api/home` until its detail endpoint was opened. | Added database-backed expiration finalization on home/admin/stats/leaderboard reads. Regression test passes. Proactive scheduling remains a listed limitation. |
| A07 | High | Automatic submission could ignore failed answer saves and lose the latest response. | The runner retries failed saves before manual or automatic submission, prevents duplicate submits, and reconciles expired submissions with the server. Forced-failure Chromium test recovered **1/1** with two answer requests and no residual error. |
| A08 | Medium | Full-row and N+1 queries caused avoidable latency. | Added SQL aggregates, JSON count/score expressions, bulk role/profile/owner/actor loading, and column-only admin summaries. See measurements below. |
| A09 | Medium | Axe found contrast violations, an unlabeled score SVG, an unlabeled settings input, and ambiguous mobile-menu controls. | Corrected colors, SVG labeling, input labeling, mobile focus/inert/dialog behavior, and shared modal focus management. Final axe scans are clean. |
| A10 | Medium | `npm audit` found one moderate and one high vulnerability through PostCSS. | Added a targeted PostCSS 8.5.23 override without a Next.js major upgrade. Final audit: **0 vulnerabilities**. |
| A11 | High | Importing the app during bootstrap could run `create_all` before schema inspection. | Added an import guard, required-schema inspection, and `--inspect-schema`; bootstrap cannot create missing tables. Regression test confirms an empty database stays empty. |
| A12 | Medium | Production could inherit local docs, missing frontend URL, or unsafe environment defaults. | Production mode now requires explicit secret/frontend/email settings; non-local API docs are disabled. Added basic security headers without blocking the Arena iframe preview. |

## 4. Verification results

### Automated checks

- `cd backend && ../.venv/bin/pytest -q`
  **24 passed, 1 warning**. The warning is the existing `StarletteDeprecationWarning` from the TestClient/HTTPX integration.
- `cd frontend && npm run build`
  **Passed; 18 routes** generated.
- `cd frontend && npm audit --omit=dev --json`
  **0 info / 0 low / 0 moderate / 0 high / 0 critical**.
- `cd backend && pip-audit -r requirements.txt`
  **27 dependencies inspected; 0 known vulnerabilities**.
- `git diff --check` and Python compilation checks passed.

### Browser journeys

Headless Chromium was run against an isolated `/tmp` SQLite database and the local Next.js/FastAPI preview:

- Landing returned **200**; `nosniff`, `no-referrer`, and permissions headers were present.
- Template dialog focus entered the dialog, Escape closed it, and focus returned to the trigger.
- Mobile menu opened without horizontal overflow at **390 × 844**.
- Registration succeeded; verification login succeeded.
- JSON import succeeded; attempt start succeeded.
- Active attempt questions contained no `answer`, `accepted`, `explanation`, or `tolerance` fields.
- Completed result was **3 / 3**, review was visible, a post-submit answer returned **409**, and the summary downloaded as `browser-physics-result.txt`.
- Forced first autosave failure displayed an error, retried successfully, and produced **1 / 1** with no residual error.
- Final route smoke checks returned **200** for `/dashboard`, `/exams`, `/question-bank`, `/templates`, `/leaderboard`, `/performance`, `/profile`, `/profile/edit`, `/settings`, `/admin`, `/privacy`, and `/terms`.
- Final stats and leaderboard requests returned **200** with no browser page errors.
- The earlier anonymous public-page check had one expected `/api/me` **401** console resource message; it was not an application exception.

### Accessibility and responsive checks

Axe WCAG 2 A/AA scans returned **zero violations** after repairs for:

- landing and dashboard;
- exams, question bank, profile, settings, student admin state, and exam result;
- the open mobile navigation menu.

The examination result also had no horizontal overflow at **390 × 844**. These are targeted automated checks, not a claim of complete accessibility certification.

## 5. Synthetic performance measurements

Benchmark setup: isolated SQLite through `TestClient`, **1,000 collections**, **5,000 attempts**, and **100 users**, five requests per endpoint. These are comparative local measurements, not a Neon or production load test.

| Endpoint | Before median | After median |
|---|---:|---:|
| `GET /api/stats` | 257.9 ms | **8.5 ms** |
| `GET /api/leaderboard` | 93.5 ms | **16.2 ms** |
| `GET /api/home` | 12.6 ms | **13.2 ms** (within noise) |
| `GET /api/admin/overview` | 310.6 ms | **14.9 ms** |
| `GET /api/admin/users` | 42.1 ms | **15.6 ms** |

Final additional medians: admin collections **26.1 ms**, admin attempts **113.7 ms**, and admin audit **9.6 ms**. Admin attempt summaries still grow with result count and should be paginated before a larger production rollout.

## 6. Privacy and security notes

- Attempt and collection owner checks remain enforced; active attempt responses hide correct-answer fields.
- The leaderboard returns only `{id, name, attempts, score, best}` aggregates. It does **not** return examination titles, questions, answers, owner emails, or raw attempt payloads; a regression test locks that contract.
- The leaderboard still derives public aggregate scores from completed attempts owned by other users. This matches the existing anonymous-ranking design, but if the product requirement is that every attempt contribution must be private or opt-in, that product decision is still pending.
- Rate limiting is thread-safe within one process but remains in-memory and process-local. Multi-worker or restarted deployments can bypass/reset it; a shared persistent limiter is still required for strong production abuse protection.
- The bootstrap command inspects required tables/columns and prints column names only. It does not print database values or create schema.
- A targeted tracked-file secret scan found no supplied GitHub token or credential value. No token was written to the workspace.

## 7. Remaining external verification and launch work

The implementation now covers the previously open product scope locally. The following items require real provider credentials or a deployed environment and were not performed during this local-only handoff:

1. Run Alembic against the intended Neon database, inspect the resulting schema/indexes, and perform the manual super-admin bootstrap.
2. Verify Brevo delivery, Google OAuth redirect/state handling, S3 avatar upload/serving, HTTPS cookies, and Render/Vercel environment variables in staging.
3. Exercise the proactive expiration worker and database-backed rate limiter with multiple API workers.
4. Run Neon concurrency/load tests, including simultaneous role changes and attempt writes, and review production indexes/query plans.
5. Complete the tracked frontend browser/axe suite and a production accessibility/penetration review before public launch.
6. Confirm the final privacy/product choices with real users: public profile opt-in, aggregate leaderboard visibility, and teacher publishing policy.

## 8. Manual Neon bootstrap checklist

Set the intended environment values locally without committing them, then inspect before promoting:

```bash
cd backend
export DATABASE_URL='the-intended-neon-connection-string'
export SECRET_KEY='a-generated-secret'
export APP_ENV='production'
export FRONTEND_URL='https://the-public-frontend.example'

../.venv/bin/python bootstrap_super_admin.py --inspect-schema
# Review the printed tables/columns, including any legacy users.role column.
# Resolve schema/migration needs deliberately before promotion.

../.venv/bin/python bootstrap_super_admin.py \
  --email 'existing-verified-account@example.com' --confirm
```

The promotion requires an existing verified account. It does not create users, accept roles from web requests, or alter schema.

## 9. Main workspace artifacts

- `AUDIT_REPORT.md` — this report.
- `AUDIT_PROGRESS.md` — checkpoint log and final status.
- `backend/test_main.py` — 24-test backend regression suite.
- `backend/bootstrap_super_admin.py` — inspection-safe manual promotion.
- `backend/main.py` — repaired APIs, authorization, scoring, expiration, and queries.
- `frontend/components/ExamRunner.jsx`, `frontend/components/ui.jsx` — autosave and dialog repairs.
- `frontend/app/page.jsx`, `frontend/components/Settings.jsx`, CSS files — accessibility repairs.
- `backend/requirements.txt`, `backend/requirements-dev.txt`, `frontend/package.json` — reproducible/audited dependencies.
