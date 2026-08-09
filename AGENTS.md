# AGENTS.md

## Cursor Cloud specific instructions

Nesio is a multi-service app. See `README.md` for the full command reference; this
section only records non-obvious caveats for running it in the Cursor Cloud VM.

### Services
- `ai-service/` — FastAPI (port 8000). Runs from its venv: `ai-service/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000`.
- `backend/` — Go API (`./cmd/api`, port 8080) and a standalone worker (`./cmd/worker`).
- `frontend/` — React + Vite dev server (port 5173).
- Postgres 16 and Redis 7 are installed natively (no Docker needed for local dev).

### Startup caveats (important)
- Start infra first (no systemd in this VM): `sudo service postgresql start` and `sudo service redis-server start`.
- Postgres uses role/db `nesio` / password `nesio_dev` / database `nesio` (matches `docker-compose.yml`). Connect at `127.0.0.1:5432`.
- Backend env vars required (values that work locally):
  - `DATABASE_URL=postgres://nesio:nesio_dev@127.0.0.1:5432/nesio?sslmode=disable`
  - `REDIS_URL=127.0.0.1:6379`  (bare `host:port` is accepted; a `redis://` URL also works)
  - `JWT_SECRET=nesio_dev_secret_change_in_prod`
  - `CONNECTOR_SECRET` must be **exactly 32 ASCII chars** (e.g. `0123456789abcdef0123456789abcdef`)
  - `AI_SERVICE_URL=http://127.0.0.1:8000`
  - `QDRANT_URL=http://127.0.0.1:6333` (optional; see below)
- **Start order matters:** the `api` process runs DB migrations on boot (`store.Migrate()`) and also starts an internal background worker. The standalone `./cmd/worker` does **not** run migrations, so starting it before the api has ever created the tables makes it exit with `relation "connectors" does not exist`. Start (or briefly run) the api first, then the worker.
- **Qdrant is optional.** It is not installed by default. Without it the api logs a non-fatal `EnsureQdrantCollection ... connection refused` warning at startup and all core flows still work; only visual-similarity search is degraded.
- **AI works without a key.** With no `GEMINI_API_KEY` the ai-service returns graceful fallback text (e.g. a created memory's body becomes "AI not configured. Add GEMINI_API_KEY to environment."). Set `GEMINI_API_KEY` for real model output.

### Frontend caveats
- The Vite `base` is `/Nesio_go/`, so open **http://localhost:5173/Nesio_go/** (a bare `/` 404s).
- The `/api/v1` → `127.0.0.1:8080` proxy only exists in the **dev** server (`npm run dev`). `npm run preview` does not proxy, so the built preview cannot reach the API.
- The app gates on auth: with no `token` in `localStorage` it renders the login/register page, not the Today dashboard.

### Lint / test / build
- Backend: `cd backend && go vet ./... && go test ./...` (unit tests only, no live DB needed).
- Frontend: `cd frontend && npm run lint:ui && npm run build`.
- Frontend e2e: `cd frontend && npx playwright test`. It is not part of CI (`.github/workflows/quality.yml` runs Go tests + a Docker perf smoke only). Two non-obvious gotchas the spec handles and any new spec must too: (1) the app gates on a `token` in `localStorage`, so seed one (`addInitScript`) or you land on the login page; (2) the app registers a service worker that calls `window.location.reload()` on `controllerchange` (see `src/main.tsx`) — block it with `test.use({ serviceWorkers: 'block' })` to avoid a reload race. `npm run preview` has no API proxy, so stub `**/api/v1/**` for hermetic runs.
