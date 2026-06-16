# AGENTS.md

## Cursor Cloud specific instructions

Persona Lab is a single Next.js 15 (App Router, TypeScript) app backed by **PostgreSQL** and the **OpenAI API**. There is one service: the Next.js app, which serves both the UI and the `/api/*` routes. Standard commands live in `package.json` and `README.md`; below are only the non-obvious cloud caveats.

### Services & how to run them
- **Postgres** is local in this environment (not Railway-managed). The cluster does **not** auto-start on a fresh VM — start it with `sudo pg_ctlcluster 16 main start` before running the app or `db:init`.
- Local DB/role used by `.env`: database `persona_lab`, role `persona`/`persona` on `localhost:5432`. `DATABASE_URL=postgresql://persona:persona@localhost:5432/persona_lab`. (`src/lib/db.ts` auto-disables SSL for `localhost`.)
- **Next.js dev server**: `npm run dev` (http://localhost:3000). Standard dev/build/start/lint scripts are in `package.json`.

### Non-obvious gotchas
- **`.env` is required and gitignored.** It must contain `DATABASE_URL` (local Postgres above) and `OPENAI_API_KEY`. `OPENAI_API_KEY` is injected into the VM as a Cursor secret, but Next.js only reads it from `.env`/process env — add it to `.env` so the dev server picks it up regardless of how it's launched.
- **`npm run db:init` does NOT load `.env`.** It is a plain Node script (`scripts/init-db.mjs`), so run it with env loaded, e.g. `set -a && . ./.env && set +a && npm run db:init`. It applies `db/schema.sql` (idempotent) and seeds `db/seed.sql` only when `personas` is empty.
- **tmux does not inherit Cursor secrets.** A tmux server started in this environment will not have `OPENAI_API_KEY` in its env, so a dev server launched inside tmux will throw `OPENAI_API_KEY is not set` unless the key is in `.env` (preferred) or exported into that shell.
- **Lint caveat:** `npm run lint` reports one pre-existing error on the auto-generated `next-env.d.ts` (`triple-slash-reference`). This is unrelated to app code; `next build` runs its own lint/type-check and passes.
- **No automated test suite** is configured. Verify changes via `npm run build` and the manual browser flow: browse `/personas`, create a session at `/research`, ask a question, and click "Summarize conversation".
