# Persona Lab — Railway template guide

Guide for **maintainers** publishing a one-click [Railway template](https://docs.railway.com/templates/create) and for **deployers** using it.

Persona Lab is **source-available**: the GitHub repository is readable and forkable for deployment and study, but it is **not** marketed or licensed as open source (there is no OSI-approved `LICENSE` file in the repo root). Deployers may run their own instance on Railway under the project’s license terms; do not assume unrestricted redistribution rights.

**Deployable app repository:** [github.com/projectsbyfouad/persona-lab](https://github.com/projectsbyfouad/persona-lab) only (not the documentation or marketing-site repos).

---

## Architecture (2 services)

| Service | Source | Role |
|---------|--------|------|
| **Postgres** | Railway PostgreSQL plugin (or a Postgres template) | Managed database; provides `DATABASE_URL` |
| **persona-lab** | GitHub: `projectsbyfouad/persona-lab` | Next.js app (Nixpacks/Railpack) |

Build and start are defined in [`railway.toml`](../railway.toml):

- **Build:** Nixpacks detects Node.js / Next.js (`npm install`, `npm run build`).
- **Start:** `npm run db:init && npm run start` — schema and starter personas are applied idempotently on each container start, then Next.js listens on `PORT`.
- **Healthcheck:** `GET /api/health` (public, no login). Returns `503` until `DATABASE_URL` and production auth env vars are set.

Enable **public HTTP networking** on the app service so users reach the UI.

---

## Environment variables (template composer)

Set these on the **app** service. Use **reference variables** for `DATABASE_URL` (e.g. `${{Postgres.DATABASE_URL}}` — pick the Postgres service name in the Railway variable picker).

### Required for a working production deploy

| Variable | Notes |
|----------|--------|
| `DATABASE_URL` | Reference from the Postgres service |
| `GEMINI_API_KEY` | Required when `AI_PROVIDER` is `gemini` (default). Legacy `VERTEX_API_KEY` also works for Vertex express mode |
| `OPENAI_API_KEY` | Required when `AI_PROVIDER=openai` |
| `ANTHROPIC_API_KEY` | Required when `AI_PROVIDER=anthropic` |
| `AUTH_USERNAME` | All three auth variables are **required in production** — middleware fails closed without them |
| `AUTH_PASSWORD` | Shared login password for the deployment |
| `AUTH_SECRET` | Cookie signing secret (e.g. `openssl rand -hex 32`) |

### Optional (sensible defaults)

| Variable | Default / behavior |
|----------|-------------------|
| `AI_PROVIDER` | `gemini` |
| `AI_MODEL` | Unset — uses provider-specific fallback below |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` (when provider is Gemini and `AI_MODEL` unset) |
| `OPENAI_MODEL` | `gpt-6-luna` |
| `ANTHROPIC_MODEL` | `claude-haiku-5-5` |
| `TLS_ALLOW_CLASSICAL_KEX` | Unset — hybrid PQ KEX preferred; set `1` only for legacy peers |
| `TLS_GROUPS` | Unset — see [`docs/post-quantum-crypto.md`](post-quantum-crypto.md) |
| `DATABASE_SSL_CA` / `DATABASE_SSL_CA_FILE` | Unset — optional PEM for Postgres TLS |
| `TLS_INSECURE_SKIP_VERIFY` | Unset — **never** in production |

Railway sets `PORT` and `NODE_ENV=production` automatically.

Full local reference: [`.env.example`](../.env.example).

---

## Publish or update the Railway template (maintainers)

Railway does **not** import a `template.json` from the repo. Templates are created and edited in the **Template Composer** (dashboard).

### Option A — Generate from a reference project

1. Deploy a golden project on Railway: Postgres + app from `projectsbyfouad/persona-lab` with variables wired as above.
2. Project **Settings** → **Generate Template from Project** → **Create Template**.
3. In the composer, confirm:
   - Postgres service retained
   - App service repo URL: `https://github.com/projectsbyfouad/persona-lab` (branch `main` unless you pin another)
   - App variables use references for `DATABASE_URL`
   - Required secrets marked for deployers: provider API key + auth trio
   - Public networking on the app
4. **Create Template** → copy the template URL (`https://railway.com/template/...`).
5. Optionally **Publish** to the marketplace (describe as source-available; do not label as open source).

### Option B — New template from scratch

1. Workspace **Templates** → **New Template**.
2. **Add service** → PostgreSQL (plugin or template).
3. **Add service** → GitHub → `projectsbyfouad/persona-lab`.
4. Configure variables and networking as in the tables above.
5. Paste description text from [`TEMPLATE.md`](../TEMPLATE.md) into the template description field.
6. Create and share the template URL.

### Ongoing maintenance

- Template deploys track the connected GitHub branch; tag or pin a branch URL if you need stability.
- When env vars or `railway.toml` change, update the reference project and **regenerate** or **edit** the template in the composer.
- Validation manifests at `railway.com/deploy/...` are maintained by Railway when a template is published; no repo file is required.

---

## Deployer quick start (via template)

1. Open the template URL and create a new project.
2. When prompted, set:
   - One AI provider API key (match `AI_PROVIDER`, default Gemini)
   - `AUTH_USERNAME`, `AUTH_PASSWORD`, `AUTH_SECRET`
3. Wait for deploy; check app logs for `[db:init] Database ready`.
4. Open the generated domain → sign in → verify `/personas` shows starter personas.

Step-by-step without a template: [`docs/build-guide.md`](build-guide.md).

---

## Security reminders for template copy

- Production deployments require login (`AUTH_*`); the app is public on `*.railway.app` but gated by your password.
- `robots.txt` / `noindex` reduce crawler discovery; they are not access control.
- Bring your own AI keys and Railway billing; Persona Lab does not ship provider credentials.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Healthcheck / deploy fails with 503 | Missing `AUTH_*` or `DATABASE_URL` | Set all required variables; redeploy |
| `DATABASE_URL is not set` | Postgres not linked | Reference Postgres `DATABASE_URL` on the app |
| AI errors | Wrong/missing provider key | Set key for selected `AI_PROVIDER` |
| Login works but no personas | `db:init` failed | Check deploy logs; verify DB connectivity |

See also [`docs/build-guide.md`](build-guide.md) troubleshooting.