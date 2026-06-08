# Persona Lab — 10-Step Build Guide

End-to-end guide to go from a fresh clone to a running Persona Lab instance on Railway with PostgreSQL and OpenAI.

**Stack:** Next.js · PostgreSQL (Railway) · OpenAI API · Railway deployment

---

## Step 1 — Clone the repository and install prerequisites

Clone the repo and confirm you have the required tools installed.

```bash
git clone https://github.com/projectsbyfouad/persona-lab.git
cd persona-lab
```

| Tool | Minimum version | Purpose |
|------|-----------------|---------|
| [Node.js](https://nodejs.org/) | 20+ | Run the Next.js app |
| [npm](https://www.npmjs.com/) | 10+ | Install dependencies |
| [Git](https://git-scm.com/) | any recent | Clone and push code |
| [psql](https://www.postgresql.org/download/) | 14+ | Run schema and seed SQL |
| [Railway account](https://railway.com/) | — | Cloud hosting and Postgres |
| [OpenAI account](https://platform.openai.com/) | — | AI generation and summarization |

---

## Step 2 — Install project dependencies

Install npm packages from the repo root.

```bash
npm install
```

This pulls in Next.js, the PostgreSQL client (`pg`), and the OpenAI SDK. A successful install creates `node_modules/` and confirms `package-lock.json` is in sync.

---

## Step 3 — Create an OpenAI API key

1. Go to [platform.openai.com/api-keys](https://platform.openai.com/api-keys).
2. Create a new secret key.
3. Store it somewhere safe — you will add it to `.env` locally and to Railway Variables in production.

Optional: decide which model to use. The app defaults to `gpt-4o-mini` if `OPENAI_MODEL` is not set. You can override it for higher-quality (and costlier) responses.

---

## Step 4 — Create a Railway project with PostgreSQL

1. Log in to [Railway](https://railway.com/).
2. Click **New Project**.
3. Add a **PostgreSQL** database service.
4. Wait for the database to finish provisioning.

Railway will generate a `DATABASE_URL` connection string for the Postgres instance. You will use this in the next steps.

---

## Step 5 — Initialize the database (schema + seed)

Run the SQL files against your Railway Postgres instance.

**Option A — Railway CLI**

```bash
railway login
railway link
railway run psql "$DATABASE_URL" -f db/schema.sql
railway run psql "$DATABASE_URL" -f db/seed.sql
```

**Option B — psql with connection string**

Copy the public connection URL from Railway → Postgres → **Connect**, then:

```bash
psql "$DATABASE_URL" -f db/schema.sql
psql "$DATABASE_URL" -f db/seed.sql
```

On Windows (PowerShell):

```powershell
psql $env:DATABASE_URL -f db/schema.sql
psql $env:DATABASE_URL -f db/seed.sql
```

**What this creates:**

- Tables: `personas`, `persona_attributes`, `research_sessions`, `session_personas`, `messages`
- Seed data: 12 starter personas with attributes

Verify with:

```bash
psql "$DATABASE_URL" -c "SELECT COUNT(*) FROM personas;"
```

You should see `12`.

---

## Step 6 — Configure local environment variables

Copy the example env file and fill in your values.

```bash
cp .env.example .env
```

Edit `.env`:

```env
DATABASE_URL=postgresql://...   # from Railway Postgres → Connect
OPENAI_API_KEY=sk-...           # from OpenAI dashboard
OPENAI_MODEL=gpt-4o-mini        # optional
```

Never commit `.env` to Git — it is already listed in `.gitignore`.

---

## Step 7 — Run the app locally and verify

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and check:

| Page | URL | Expected result |
|------|-----|-----------------|
| Home | `/` | Landing page with links |
| Personas | `/personas` | Grid of 12 seeded personas |
| Research | `/research` | Session setup form and persona checkboxes |

**Quick smoke test:**

1. Go to **Research**.
2. Select 2–3 personas and optionally set a topic.
3. Click **Start research session**.
4. Ask a question (e.g. “Would you pay $15/month for this app?”).
5. Confirm persona responses appear, followed by a synthesized summary.

If personas fail to load, check `DATABASE_URL`. If chat fails, check `OPENAI_API_KEY`.

---

## Step 8 — Connect Railway to GitHub and deploy the app

1. In Railway, add a **New Service** → **GitHub Repo**.
2. Select the `persona-lab` repository.
3. Railway detects Next.js via Nixpacks (see `railway.toml`).
4. Trigger a deploy — Railway runs `npm install`, `npm run build`, and `npm run start`.

Ensure the app service and Postgres service live in the **same Railway project**.

---

## Step 9 — Link services and set production variables

In the Railway app service:

1. **Variables** → add:
   - `OPENAI_API_KEY` — your OpenAI secret key
   - `OPENAI_MODEL` — optional (defaults to `gpt-4o-mini`)

2. **Link Postgres to the app service** so Railway injects `DATABASE_URL` automatically:
   - Open the Postgres service → **Connect** → reference `DATABASE_URL` in the app service, or use Railway’s variable reference syntax (`${{Postgres.DATABASE_URL}}`).

3. Redeploy the app after variables are set.

The app reads configuration from the environment — no code changes are needed between local and production.

---

## Step 10 — Verify production and run your first research session

1. Open the public URL Railway assigns to your app service.
2. Visit `/personas` — confirm seeded personas load.
3. Start a research session at `/research`.
4. Ask a product or messaging question and review the cross-persona summary.

**Production checklist:**

- [ ] `/personas` shows 12 personas
- [ ] Research session creates successfully
- [ ] OpenAI responses return without 500 errors
- [ ] Summary appears in the chat and sidebar
- [ ] No secrets exposed in the browser or Git history

---

## Project structure reference

```
persona-lab/
├── db/
│   ├── schema.sql          # PostgreSQL tables and indexes
│   └── seed.sql            # Starter persona library
├── docs/
│   └── build-guide.md      # This guide
├── src/
│   ├── app/                # Pages and API routes
│   ├── components/         # UI components
│   └── lib/                # DB, OpenAI, research logic
├── .env.example            # Environment variable template
├── railway.toml            # Railway deploy config
└── package.json
```

## Troubleshooting

| Problem | Likely cause | Fix |
|---------|--------------|-----|
| “DATABASE_URL is not set” | Missing env var | Add `DATABASE_URL` locally or link Postgres on Railway |
| “OPENAI_API_KEY is not set” | Missing API key | Set in `.env` or Railway Variables |
| Empty persona library | Schema/seed not run | Re-run `db/schema.sql` and `db/seed.sql` |
| SSL connection errors | Local psql → Railway | Use Railway’s connection string; app uses SSL in production |
| Build fails on Railway | Node version | Railway/Nixpacks should use Node 20+; check deploy logs |

## Next steps

- Add more personas in `db/seed.sql` or via a future admin UI
- Enrich persona backstories with OpenAI batch jobs
- Experiment with different `OPENAI_MODEL` values for response quality
- Compare persona reactions across multiple research sessions

---

*Personas are fictional and AI-generated. Treat all output as a creative thinking aid, not real user research.*
