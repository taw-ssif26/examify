# Examify v0.1

## Local
    cd backend && pip install -r requirements.txt && uvicorn main:app --reload   # verify link prints here
    cd frontend && npm install && npm run dev
    cd backend && pytest
API docs: http://localhost:8000/docs

## Deploy
1. Neon: create a database, copy the pooled connection string.
2. Render web service: root `backend`, build `pip install -r requirements.txt`,
   start `uvicorn main:app --host 0.0.0.0 --port $PORT`, env vars from `.env.example`.
3. Vercel: root `frontend`, env `API_URL=https://<service>.onrender.com` (no trailing slash), deploy.
4. Set Render `FRONTEND_URL` to the Vercel URL and redeploy.

## Done
Register, email verify, login/logout; JSON import with validation (MCQ, text, numeric);
shuffle, overall timer, autosave, resume, server scoring, negative marks, results, history.

## Not done
Google sign-in, password reset, profiles, question editor, templates, public exams,
leaderboards, teacher/admin/moderation, answer locking, one-by-one mode, short answers,
Alembic (tables are auto-created; add before changing the schema), TypeScript, shadcn.
Rate limits are in memory (single instance only).
# examify
