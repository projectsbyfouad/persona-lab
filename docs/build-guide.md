# Persona Lab — Railway Cloud Deployment Guide

End-to-end guide to deploy Persona Lab entirely on **Railway** — no local install, `.env` file, or localhost testing required. Everything happens in GitHub, the Railway dashboard, and your production URL.

**Stack:** Next.js · PostgreSQL (Railway) · Gemini, OpenAI, or Anthropic · Railway deployment

---

## Step 1 — Gather accounts and put the code on GitHub

You need GitHub and Railway accounts, plus an API account for whichever AI provider you choose.

| Requirement | Purpose |
|-------------|---------|
| [GitHub](https://github.com/) account | Source repo Railway deploys from |
| [Railway](https://railway.com/) account | Hosts the app and managed Postgres |
| [Google AI Studio](https://aistudio.google.com/apikey), [OpenAI](https://platform.openai.com/api-keys), or [Anthropic](https://console.anthropic.com/settings/keys) | API key for the selected AI provider |

**Repository:** Use [projectsbyfouad/persona-lab](https://github.com/projectsbyfouad/persona-lab) or fork it to your own GitHub account. Railway connects directly to GitHub — you do not need to clone or run the project on your machine.

---

## Step 2 — Choose an AI provider and create an API key

Choose one provider and create an API key:

- **Gemini (default):** create a key in [Google AI Studio](https://aistudio.google.com/apikey). The legacy Vertex AI express-mode `VERTEX_API_KEY` is also supported.
- **OpenAI:** create a key in [OpenAI API keys](https://platform.openai.com/api-keys).
- **Anthropic Claude:** create a key in [Anthropic Console](https://console.anthropic.com/settings/keys).

Copy the key somewhere safe temporarily. Set `AI_PROVIDER` to `gemini`, `openai`, or `anthropic` in Step 5 (it defaults to `gemini`). Optionally set `AI_MODEL` to a model supported by that provider; otherwise the app uses its provider default. The provider-specific `GEMINI_MODEL`, `OPENAI_MODEL`, and `ANTHROPIC_MODEL` variables remain available as fallbacks when `AI_MODEL` is unset.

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

### Set AI provider variables

In the same **Variables** panel, set `AI_PROVIDER` and only the matching provider key:

| Variable | Required | Value |
|----------|----------|-------|
| `AI_PROVIDER` | No | `gemini` (default), `openai`, or `anthropic` |
| `GEMINI_API_KEY` | If Gemini | Your Google AI Studio API key; alternatively use legacy `VERTEX_API_KEY` |
| `OPENAI_API_KEY` | If OpenAI | Your OpenAI API key |
| `ANTHROPIC_API_KEY` | If Anthropic | Your Anthropic API key |
| `AI_MODEL` | No | Model supported by the selected provider; takes precedence over provider-specific model variables |
| Provider model | No | `GEMINI_MODEL`, `OPENAI_MODEL`, or `ANTHROPIC_MODEL`, used only when `AI_MODEL` is unset |
| `AUTH_USERNAME` | Yes | Login username — all three `AUTH_*` variables are required in production |
| `AUTH_PASSWORD` | Yes | Shared login password for your deployment |
| `AUTH_SECRET` | Yes | Cookie signing secret (`openssl rand -hex 32`) |

Do not commit API keys to Git. Railway Variables are the only place secrets belong for this deployment path.

---

## Step 6 — Verify automatic database initialization

Database initialization is automatic. On every deploy/redeploy and app start, Railway runs `npm run db:init` before Next.js. The initializer applies the idempotent schema and upserts the 12 starter personas and their default attributes. It preserves user-created personas, starter persona active/folder settings, and additional user-added attributes.

After a successful deploy, open the Postgres service’s **Data** / **Query** view and verify:

**What this creates:**

- Tables: `personas`, `persona_attributes`, `research_sessions`, `session_personas`, `messages`, and synthesis tables
- Seed data: 12 starter personas with attributes

```sql
SELECT COUNT(*) FROM personas WHERE seed_key IS NOT NULL;
```

Expected result: `12`. If initialization fails, the app start fails and Railway logs show the `[db:init]` error; check that `DATABASE_URL` is linked to the Postgres service.

---

## Step 7 — Redeploy the app

After provider variables are set:

1. Open the **app service** → **Deployments**.
2. Click **Redeploy** on the latest deployment (or push a trivial commit to trigger a new build).

This ensures the running app has `DATABASE_URL`, the selected provider credentials, and the latest schema/starter data.

---

## Step 8 — Open your production URL

1. In the app service, open **Settings** → **Networking** (or **Generate Domain**).
2. Enable a public domain if one is not already assigned.
3. Open the Railway URL in your browser and sign in with `AUTH_USERNAME` / `AUTH_PASSWORD`.

Confirm the home page loads at `/` after authentication.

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

If personas fail to load, confirm Step 6 completed and `DATABASE_URL` is linked (Step 5). If AI features fail, confirm `AI_PROVIDER` and its matching API key are set and redeploy.

---

## Step 10 — Production checklist

- [ ] App service and Postgres are in the same Railway project
- [ ] `DATABASE_URL` is referenced from the linked Postgres service
- [ ] `AI_PROVIDER` and its matching provider API key are set in Railway Variables
- [ ] `AUTH_USERNAME`, `AUTH_PASSWORD`, and `AUTH_SECRET` are set (sign-in required to use the app)
- [ ] Deploy logs show `[db:init] Database ready`
- [ ] `/personas` shows 12 personas on the public Railway URL
- [ ] Research session creates successfully on the public URL
- [ ] AI provider responses return without 500 errors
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
│   └── lib/                # DB, multi-provider AI, research logic
├── railway.toml            # Railway deploy config (Nixpacks, start command)
└── package.json
```

## Troubleshooting

| Problem | Likely cause | Fix |
|---------|--------------|-----|
| “DATABASE_URL is not set” | Postgres not linked to app | Add `${{Postgres.DATABASE_URL}}` (or equivalent) in app Variables; redeploy |
| “API_KEY is not set” | Missing selected provider API key | Set the key matching `AI_PROVIDER` in app service **Variables**; redeploy |
| Empty persona library | Database init failed or seed rows are missing | Check app deploy logs for `[db:init]`; verify `DATABASE_URL` is linked, then redeploy |
| Build fails on Railway | Node or dependency issue | Check deploy logs; Railway/Nixpacks uses Node 20+ for Next.js |
| 500 errors on `/research` | Invalid provider key, model, or quota | Verify provider settings and billing/quotas with the selected provider |
| App deploys but pages error | DB init before redeploy | Complete Step 6, then redeploy (Step 7) |

## Next steps

- Add more personas in `db/seed.sql` (edit on GitHub, re-run seed SQL in Railway) or via a future admin UI
- Experiment with providers and their model environment variables
- Compare persona reactions across multiple research sessions

---

*Personas are fictional and AI-generated. Treat all output as a creative thinking aid, not real user research.*
