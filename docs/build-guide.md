# Persona Lab — Railway Cloud Deployment Guide

End-to-end guide to deploy Persona Lab entirely on **Railway** — no local install, `.env` file, manual SQL, or localhost testing required. The app creates Postgres tables and seed data automatically on each deploy startup.

**Stack:** Next.js · PostgreSQL (Railway) · OpenAI API · Railway deployment

---

## Step 1 — Gather accounts and put the code on GitHub

You need three accounts and a copy of this repository on GitHub.

| Requirement | Purpose |
|-------------|---------|
| [GitHub](https://github.com/) account | Source repo Railway deploys from |
| [Railway](https://railway.com/) account | Hosts the app and managed Postgres |
| [OpenAI](https://platform.openai.com/) account | Persona simulation and summarization |

**Repository:** Use [projectsbyfouad/persona-lab](https://github.com/projectsbyfouad/persona-lab) or fork it to your own GitHub account. Railway connects directly to GitHub — you do not need to clone or run the project on your machine.

---

## Step 2 — Create an OpenAI API key

1. Go to [platform.openai.com/api-keys](https://platform.openai.com/api-keys).
2. Create a new secret key.
3. Copy it somewhere safe temporarily — you will paste it into Railway Variables in Step 5.

Optional: decide which model to use. The app defaults to `gpt-4o-mini` when `OPENAI_MODEL` is unset. Set `OPENAI_MODEL` in Railway if you want a different model.

---

## Step 3 — Create a Railway project with PostgreSQL

1. Log in to [Railway](https://railway.com/).
2. Click **New Project**.
3. Add a **PostgreSQL** database service.
4. Wait for provisioning to finish.

Railway generates a `DATABASE_URL` for this Postgres instance. You will link it to the app service in Step 5.

---

## Step 4 — Deploy the app from GitHub

1. In the same Railway project, click **New Service** → **GitHub Repo**.
2. Authorize Railway to access GitHub if prompted.
3. Select the `persona-lab` repository (your fork or the upstream repo).
4. Railway detects Next.js via Nixpacks (see `railway.toml`) and starts a deploy.

On each deploy, Railway runs `npm install` and `npm run build`. At startup it runs `npm run db:init` (applies `db/schema.sql` and loads `db/seed.sql` when the database is empty), then `npm run start`.

Keep the **app service** and **Postgres service** in the **same Railway project**.

---

## Step 5 — Link Postgres and set environment variables

In the **app service** (not Postgres):

### Link the database

Reference the Postgres `DATABASE_URL` so Railway injects it into the app:

1. Open the app service → **Variables**.
2. Add a variable reference to the Postgres service’s `DATABASE_URL`, for example `${{Postgres.DATABASE_URL}}` (use Railway’s variable picker if the service name differs).

Alternatively: Postgres service → **Connect** → follow Railway’s steps to expose `DATABASE_URL` to the app service.

### Set OpenAI variables

In the same **Variables** panel, add:

| Variable | Required | Value |
|----------|----------|-------|
| `OPENAI_API_KEY` | Yes | Your OpenAI secret key from Step 2 |
| `OPENAI_MODEL` | No | e.g. `gpt-4o-mini` (default if omitted) |

Do not commit API keys to Git. Railway Variables are the only place secrets belong for this deployment path.

---

## Step 6 — Redeploy the app

After variables are set:

1. Open the **app service** → **Deployments**.
2. Click **Redeploy** on the latest deployment (or push a commit to trigger a new build).

On startup, the deploy logs should show `[db:init] Applying schema` and, on first run, `[db:init] Seed data loaded`. Subsequent deploys skip seeding when personas already exist.

**What gets created automatically:**

- Tables: `personas`, `persona_attributes`, `research_sessions`, `session_personas`, `messages`
- Seed data: 12 starter personas with attributes (first deploy only)

---

## Step 7 — Open your production URL

1. In the app service, open **Settings** → **Networking** (or **Generate Domain**).
2. Enable a public domain if one is not already assigned.
3. Open the Railway URL in your browser.

Confirm the home page loads at `/`.

---

## Step 8 — Verify production in the browser

Use only your Railway URL — not `localhost`.

| Page | Path | Expected result |
|------|------|-----------------|
| Home | `/` | Landing page with navigation links |
| Personas | `/personas` | Grid of 12 seeded personas |
| Research | `/research` | Session setup form and persona checkboxes |

**Smoke test on production:**

1. Go to **Research**.
2. Select 2–3 personas and optionally set a topic.
3. Click **Start research session**.
4. Ask a question (e.g. “Would you pay $15/month for this app?”).
5. Confirm persona responses appear, followed by a synthesized summary.

If personas fail to load, confirm `DATABASE_URL` is linked (Step 5) and check deploy logs for `[db:init]` errors. If chat fails, confirm `OPENAI_API_KEY` is set.

---

## Step 9 — Confirm database initialization in deploy logs

In the app service **Deployments** → latest deploy → **View logs**, look for:

```
[db:init] Applying schema from db/schema.sql
[db:init] Personas table empty — loading db/seed.sql
[db:init] Seed data loaded
[db:init] Database ready
```

On later deploys you should see `Found 12 personas — skipping seed` instead of the seed lines.

---

## Step 10 — Production checklist

- [ ] App service and Postgres are in the same Railway project
- [ ] `DATABASE_URL` is referenced from the linked Postgres service
- [ ] `OPENAI_API_KEY` is set in Railway Variables
- [ ] Deploy logs show `[db:init] Database ready`
- [ ] `/personas` shows 12 personas on the public Railway URL
- [ ] Research session creates successfully on the public URL
- [ ] OpenAI responses return without 500 errors
- [ ] Summary appears in the chat and sidebar
- [ ] No secrets appear in the browser, deploy logs, or Git history

---

## Project structure reference

```
persona-lab/
├── db/
│   ├── schema.sql          # PostgreSQL tables and indexes (auto-applied on deploy)
│   └── seed.sql            # Starter persona library (auto-loaded when empty)
├── scripts/
│   └── init-db.mjs         # Runs before npm start on Railway
├── docs/
│   └── build-guide.md      # This guide
├── src/
│   ├── app/                # Pages and API routes
│   ├── components/         # UI components
│   └── lib/                # DB, OpenAI, research logic
├── railway.toml            # Railway deploy config (db:init + start)
└── package.json
```

## Troubleshooting

| Problem | Likely cause | Fix |
|---------|--------------|-----|
| “DATABASE_URL is not set” | Postgres not linked to app | Add `${{Postgres.DATABASE_URL}}` in app Variables; redeploy |
| “OPENAI_API_KEY is not set” | Missing API key | Set in app service **Variables**; redeploy |
| `[db:init] Failed` in logs | Postgres unreachable or SQL error | Confirm Postgres is running; check full error in deploy logs |
| Empty persona library | Init failed or vars missing on first deploy | Fix `DATABASE_URL`, redeploy, confirm `[db:init] Seed data loaded` in logs |
| Build fails on Railway | Node or dependency issue | Check deploy logs; Railway/Nixpacks uses Node 20+ for Next.js |
| 500 errors on `/research` | Invalid OpenAI key or quota | Verify key in Railway Variables; check OpenAI dashboard usage |

## Next steps

- Add more personas in `db/seed.sql` (requires clearing or extending seed logic) or via a future admin UI
- Enrich persona backstories with OpenAI batch jobs
- Experiment with different `OPENAI_MODEL` values in Railway Variables
- Compare persona reactions across multiple research sessions

---

*Personas are fictional and AI-generated. Treat all output as a creative thinking aid, not real user research.*
