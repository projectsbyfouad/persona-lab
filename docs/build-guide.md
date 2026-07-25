# Persona Lab — Railway Cloud Deployment Guide

End-to-end guide to deploy Persona Lab entirely on **Railway** — no local install, `.env` file, or localhost testing required. Everything happens in GitHub, the Railway dashboard, and your production URL.

**Stack:** Next.js · PostgreSQL (Railway) · GCP Vertex AI (Gemini) · Railway deployment

---

## Step 1 — Gather accounts and put the code on GitHub

You need three accounts and a copy of this repository on GitHub.

| Requirement | Purpose |
|-------------|---------|
| [GitHub](https://github.com/) account | Source repo Railway deploys from |
| [Railway](https://railway.com/) account | Hosts the app and managed Postgres |
| [Google Cloud](https://console.cloud.google.com/) account | Vertex AI Gemini for persona simulation and summarization |

**Repository:** Use [projectsbyfouad/persona-lab](https://github.com/projectsbyfouad/persona-lab) or fork it to your own GitHub account. Railway connects directly to GitHub — you do not need to clone or run the project on your machine.

---

## Step 2 — Create a Vertex AI API key

1. Open [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Create (or copy) an API key for Vertex AI express mode. See [Vertex AI express mode overview](https://cloud.google.com/vertex-ai/generative-ai/docs/start/express-mode/overview).
3. Copy it somewhere safe temporarily — you will paste it into Railway Variables in Step 5.

Optional: decide which Gemini model to use. The app defaults to `gemini-3.5-flash` when `GEMINI_MODEL` is unset. Set `GEMINI_MODEL` in Railway if you need a different model id.

---

## Step 3 — Create a Railway project with PostgreSQL

1. Log in to [Railway](https://railway.com/).
2. Click **New Project**.
3. Add a **PostgreSQL** database service.
4. Wait for provisioning to finish.

Railway generates a `DATABASE_URL` for this Postgres instance. You will link it to the app service in Step 5 and run schema SQL against it in Step 6.

---

## Step 4 — Deploy the app from GitHub

1. In the same Railway project, click **New Service** → **GitHub Repo**.
2. Authorize Railway to access GitHub if prompted.
3. Select the `persona-lab` repository (your fork or the upstream repo).
4. Railway detects Next.js via Nixpacks (see `railway.toml`) and starts a deploy.

On each push to the connected branch, Railway runs `npm install`, `npm run build`, and `npm run start`. The first deploy may fail until environment variables and the database are configured — that is expected; complete Steps 5–7 next.

Keep the **app service** and **Postgres service** in the **same Railway project**.

---

## Step 5 — Link Postgres and set environment variables

In the **app service** (not Postgres):

### Link the database

Reference the Postgres `DATABASE_URL` so Railway injects it into the app:

1. Open the app service → **Variables**.
2. Add a variable reference to the Postgres service’s `DATABASE_URL`, for example `${{Postgres.DATABASE_URL}}` (use Railway’s variable picker if the service name differs).

Alternatively: Postgres service → **Connect** → follow Railway’s steps to expose `DATABASE_URL` to the app service.

### Set Vertex AI variables

In the same **Variables** panel, add:

| Variable | Required | Value |
|----------|----------|-------|
| `VERTEX_API_KEY` | Yes | Your Vertex AI API key from Step 2 |
| `GEMINI_MODEL` | No | e.g. `gemini-3.5-flash` (default if omitted) |

Do not commit API keys to Git. Railway Variables are the only place secrets belong for this deployment path.

---

## Step 6 — Initialize the database (schema + seed)

Run the SQL in `db/schema.sql` and `db/seed.sql` against your Railway Postgres instance using the **Railway dashboard** — no local `psql` or CLI required.

1. Open the **Postgres service** in Railway.
2. Go to the **Data** tab (or **Query** / SQL editor, depending on the current Railway UI).
3. Open [`db/schema.sql`](https://github.com/projectsbyfouad/persona-lab/blob/main/db/schema.sql) on GitHub, copy the full file contents, paste into the query editor, and run it.
4. Repeat for [`db/seed.sql`](https://github.com/projectsbyfouad/persona-lab/blob/main/db/seed.sql).

**What this creates:**

- Tables: `personas`, `persona_attributes`, `research_sessions`, `session_personas`, `messages`
- Seed data: 12 starter personas with attributes

**Verify in the same query editor:**

```sql
SELECT COUNT(*) FROM personas;
```

Expected result: `12`.

---

## Step 7 — Redeploy the app

After variables are set and the database is initialized:

1. Open the **app service** → **Deployments**.
2. Click **Redeploy** on the latest deployment (or push a trivial commit to trigger a new build).

This ensures the running app has `DATABASE_URL`, `VERTEX_API_KEY`, and a populated database.

---

## Step 8 — Open your production URL

1. In the app service, open **Settings** → **Networking** (or **Generate Domain**).
2. Enable a public domain if one is not already assigned.
3. Open the Railway URL in your browser.

Confirm the home page loads at `/`.

---

## Step 9 — Verify production in the browser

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

If personas fail to load, confirm Step 6 completed and `DATABASE_URL` is linked (Step 5). If chat fails, confirm `VERTEX_API_KEY` is set and redeploy.

---

## Step 10 — Production checklist

- [ ] App service and Postgres are in the same Railway project
- [ ] `DATABASE_URL` is referenced from the linked Postgres service
- [ ] `VERTEX_API_KEY` is set in Railway Variables
- [ ] `db/schema.sql` and `db/seed.sql` have been run against production Postgres
- [ ] `/personas` shows 12 personas on the public Railway URL
- [ ] Research session creates successfully on the public URL
- [ ] Gemini responses return without 500 errors
- [ ] Summary appears in the chat and sidebar
- [ ] No secrets appear in the browser, deploy logs, or Git history

---

## Project structure reference

```
persona-lab/
├── db/
│   ├── schema.sql          # PostgreSQL tables and indexes (run in Railway Query)
│   └── seed.sql            # Starter persona library (run in Railway Query)
├── docs/
│   └── build-guide.md      # This guide
├── src/
│   ├── app/                # Pages and API routes
│   ├── components/         # UI components
│   └── lib/                # DB, Vertex AI Gemini, research logic
├── railway.toml            # Railway deploy config (Nixpacks, start command)
└── package.json
```

## Troubleshooting

| Problem | Likely cause | Fix |
|---------|--------------|-----|
| “DATABASE_URL is not set” | Postgres not linked to app | Add `${{Postgres.DATABASE_URL}}` (or equivalent) in app Variables; redeploy |
| “VERTEX_API_KEY is not set” | Missing API key | Set in app service **Variables**; redeploy |
| Empty persona library | Schema/seed not run | Re-run `db/schema.sql` and `db/seed.sql` in Railway Postgres **Data** / Query |
| Build fails on Railway | Node or dependency issue | Check deploy logs; Railway/Nixpacks uses Node 20+ for Next.js |
| 500 errors on `/research` | Invalid Vertex key or quota | Verify key in Railway Variables; check Google Cloud billing/quotas |
| App deploys but pages error | DB init before redeploy | Complete Step 6, then redeploy (Step 7) |

## Next steps

- Add more personas in `db/seed.sql` (edit on GitHub, re-run seed SQL in Railway) or via a future admin UI
- Enrich persona backstories with Gemini batch jobs
- Experiment with different `GEMINI_MODEL` values in Railway Variables
- Compare persona reactions across multiple research sessions

---

*Personas are fictional and AI-generated. Treat all output as a creative thinking aid, not real user research.*
