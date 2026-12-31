# Audit progress

## Checkpoint 1 — baseline and hardening

- Baseline `pytest`: 14 passed.
- Baseline Next.js production build: 18 routes.
- Baseline npm audit found one moderate and one high PostCSS dependency advisory.
- Isolated reproductions confirmed unsafe/blank imports, unverified staff admin access, decimal overflow, missing production email behavior, and timer/autosave defects.
- Initial hardening covered configuration validation, normalized imports, staff verification checks, bounded scoring, security headers, and regression tests.
- Profile/role and expanded-admin controls were committed separately as `1f3a040`, `e16a02e`, and `f5d8d24`.

## Checkpoint 2 — accessibility and performance

- Frontend production build passed with 18 routes after contrast, SVG naming, settings-label, and mobile-menu repairs.
- Settled axe scans returned empty violation arrays for landing, dashboard, exams, question bank, profile, settings, student admin, exam result, and mobile navigation.
- Isolated SQLite benchmark used 1,000 collections, 5,000 attempts, and 100 users.
- Median `/api/stats` improved from 257.9 ms to 8.5 ms; `/api/leaderboard` from 93.5 ms to 16.2 ms; `/api/admin/overview` from 310.6 ms to 14.9 ms; `/api/admin/users` from 42.1 ms to 15.6 ms.
- Additional final medians: admin collections 26.1 ms, admin attempts 113.7 ms, admin audit 9.6 ms.
- The benchmark is comparative only, not a production load test.

## Checkpoint 3 — final verification and handoff

- Reproduced the critical race before repair: two simultaneous super-admin demotions returned `[200, 200]` and left zero super admins.
- Added process serialization and ordered Postgres row locking; added deterministic concurrency regression coverage.
- Added aggregate-contract, delivery-failure retry, and empty-legacy-collection regressions.
- Final backend suite: **24 passed, 1 existing TestClient/HTTPX warning**.
- Final frontend build: **18 routes passed**.
- Final dependency scans: npm **0 vulnerabilities**; pip-audit **27 dependencies, 0 known vulnerabilities**.
- Restarted isolated services with the final backend and repeated browser checks: autosave recovery **1/1**, dashboard/landing axe scans clean, 12 authenticated route checks **200**, stats/leaderboard **200**, no page errors.
- Previous Chromium evidence included result **3/3**, late answer **409**, successful summary download, mobile-menu and dialog focus/keyboard checks, and hidden active-answer fields.
- Stopped both isolated preview processes and removed temporary SQLite databases and one-shot browser/audit scripts.
- The local ignored `backend/dev.db` was not included in the commit; current audit data was isolated in `/tmp` databases.
- Full findings, limitations, bootstrap checklist, route map, and evidence are in `AUDIT_REPORT.md`.

## Final status

## Checkpoint 4 — full production implementation

- Added additive Alembic migrations and verified fresh and legacy SQLite schemas without losing existing rows; populated-database downgrades are refused before destructive DDL.
- Added production-only migration startup, proactive expiration, database-backed rate limiting, health/structured logging, maintenance mode, secure session rotation, and paginated admin APIs.
- Added Google OAuth, expiring hashed password resets with session revocation, Brevo delivery retries, and S3-compatible avatar storage.
- Added teacher roles, public examination/template/competition APIs, competition registration/scheduling, topic/timing analytics, period leaderboards, opt-in public profiles, and live landing/catalog UI.
- Added dark/light/system themes, text scaling, publishing controls, teacher studio, admin pagination/settings, and removed obsolete preview data.
- Added Render/Vercel/CI configuration and a complete deployment/staging runbook in `README.md`.
- Backend regression suite: **39 passed**. Frontend production build: **20 routes passed**. Fresh, intermediate legacy, and oldest legacy SQLite migration checks passed, including row preservation.
- Current Chromium verification covered registration/verification, password reset and session revocation, public catalog discovery, exam scoring, analytics, profile privacy, settings, admin pagination/settings, teacher publishing, and role restrictions. A temporary mocked Google provider also verified the same-origin Next.js callback, cookie, relative redirect, and resulting session; no live Google request was made.
- Current settled axe scans passed for anonymous desktop/mobile routes, authenticated student/admin routes, mobile navigation, public profile, active/completed exam runner, mobile dashboard, and teacher studio.
- `npm audit --omit=dev`: **0 vulnerabilities**. `pip-audit -r requirements.txt`: **no known vulnerabilities**.
- No live deployment was performed, per the requested handoff. Neon/PostgreSQL, Brevo, Google, S3, Render, Vercel, and multi-worker production behavior remain explicitly pending staging verification.

## Current handoff status

Implementation is locally verified and ready for staging. The final change set is ready to commit and push after the last validation run; no production credentials or production data were accessed. The Google callback configuration now uses the frontend same-origin `/api` proxy so the session cookie is usable after the Vercel redirect; live Google verification is still pending.
