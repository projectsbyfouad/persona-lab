# Persona Lab

A personal AI experimentation project focused on synthetic user research.

## Purpose

This project explores whether AI can be used to simulate different types of users and provide feedback from their unique perspectives.

The idea is simple: create fictional personas with distinct backgrounds, motivations, preferences, and biases, then use those personas to evaluate ideas, products, designs, and messaging.

My goal is not to build a scientifically accurate market research tool. Instead, I want to experiment with how AI-generated characters can help challenge assumptions, reveal blind spots, and generate alternative viewpoints.

## Architecture

Persona Lab is deployed on **Railway** with three main components:

```
Chat UI → App (Railway) → PostgreSQL (Railway-managed)
                        → Gemini / OpenAI / Anthropic API
```

| Component | Role |
|-----------|------|
| **Railway** | Hosts the app; provides managed Postgres and environment variable injection |
| **PostgreSQL** | Stores structured persona attributes, multi-value tags, research sessions, and chat history |
| **AI provider** | Gemini, OpenAI, or Anthropic for persona generation, simulated responses, and research summarization |
| **Chat UI** | Ask research questions; receive per-persona feedback and cross-persona summaries |

Post-quantum TLS policy (hybrid **X25519MLKEM768**, verified certs, no classical-only X25519 by default) is documented in [docs/post-quantum-crypto.md](docs/post-quantum-crypto.md).

### Database

PostgreSQL is provisioned as a Railway plugin. Railway injects `DATABASE_URL` into the app service automatically.

The schema separates:

- **Structured columns** on `personas` (age, gender, occupation, etc.) for filtering and comparison
- **Multi-value attributes** in `persona_attributes` (values, preferences, pain points, interests, traits)
- **Research sessions** and **messages** for chat history and synthesized summaries

Schema source: [`db/schema.sql`](db/schema.sql)

Full setup walkthrough: [`docs/build-guide.md`](docs/build-guide.md)

#### Initialize the database

On every Railway start/redeploy, `railway.toml` runs `npm run db:init` before starting Next.js. The initializer reapplies the idempotent schema and upserts the 12 app-managed starter personas and their default attributes. User-created personas and user-added attributes are preserved.

To initialize manually (optional):

```bash
psql "$DATABASE_URL" -f db/schema.sql
psql "$DATABASE_URL" -f db/seed.sql
```

### Local development

```bash
cp .env.example .env   # set DATABASE_URL, AI_PROVIDER, and the matching provider API key
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment variables

Copy [`.env.example`](.env.example) to `.env` for local development.

| Variable | Source | Purpose |
|----------|--------|---------|
| `DATABASE_URL` | Railway Postgres plugin (auto-injected) | PostgreSQL connection string |
| `AI_PROVIDER` | `gemini` (default), `openai`, or `anthropic` | Selects the AI provider for all generated content |
| `GEMINI_API_KEY` | [Google AI Studio](https://aistudio.google.com/apikey) | Gemini API key; alternatively use legacy `VERTEX_API_KEY` for Vertex AI |
| `OPENAI_API_KEY` | [OpenAI API keys](https://platform.openai.com/api-keys) | Required when `AI_PROVIDER=openai` |
| `ANTHROPIC_API_KEY` | [Anthropic Console](https://console.anthropic.com/settings/keys) | Required when `AI_PROVIDER=anthropic` |
| `AI_MODEL` | Optional | Model for the selected provider; must be supported by that provider |
| `GEMINI_MODEL` / `OPENAI_MODEL` / `ANTHROPIC_MODEL` | Optional fallbacks | Provider-specific models used only when `AI_MODEL` is unset |
| `AUTH_USERNAME` | **Required on Railway** | Login username (all three `AUTH_*` vars required in production) |
| `AUTH_PASSWORD` | **Required on Railway** | Shared login password for the deployment |
| `AUTH_SECRET` | **Required on Railway** | Random string for signing session cookies (e.g. `openssl rand -hex 32`) |

Never commit `.env` or API keys to the repository.

### Security model

- **Publicly reachable, private by login**: A Railway deployment on `*.railway.app` is reachable from the public internet, gated by the shared-password login (`AUTH_USERNAME`, `AUTH_PASSWORD`, `AUTH_SECRET`) with HTTP-only/Secure/SameSite=Lax session cookies, 12-hour idle expiration, per-IP/per-username login lockout, and per-session AI rate limiting.
- **`noindex` and `robots.txt` are not access control**: Search-engine directives only reduce discovery by crawlers; they do not restrict who can reach the URL.
- **Rotating the password**: Update `AUTH_PASSWORD` in Railway **Variables** and redeploy. Existing session tokens include a fingerprint of the configured password and are invalidated immediately on redeploy.
- **Sensitive work**: If you handle sensitive research data or need stricter network isolation, put a custom domain with an access proxy (such as Cloudflare Access or Tailscale) in front of the Railway service.

### Deploy to Railway

One-click deploy: [Deploy on Railway](https://railway.com/deploy/persona-lab-ai-user-research) (template setup for maintainers: [`docs/railway-template.md`](docs/railway-template.md) and [`TEMPLATE.md`](TEMPLATE.md)).

Manual deploy:

1. Push this repo to GitHub (or use [projectsbyfouad/persona-lab](https://github.com/projectsbyfouad/persona-lab)).
2. Create a new [Railway](https://railway.com) project and connect the repository.
3. Add a **PostgreSQL** plugin to the project — Railway sets `DATABASE_URL` on linked services.
4. Set `AI_PROVIDER`, its matching API key, and **`AUTH_USERNAME` / `AUTH_PASSWORD` / `AUTH_SECRET`** in app **Variables** (required in production).
5. Deploy — Railway builds the app, runs `db:init`, then starts Next.js. Healthcheck: `/api/health`.

### License

Persona Lab is **source-available**, not open source. You may view the code and deploy unmodified copies for your own use (including via the Railway template). You may not modify the software or redistribute modified copies without permission. See [`LICENSE`](LICENSE) for full terms.

### Project structure

```
src/app/          Next.js App Router pages and API routes
src/components/   UI components (personas, research chat)
src/lib/          Database, multi-provider AI, and research orchestration
db/schema.sql     PostgreSQL schema
db/seed.sql       Sample personas (12 starter profiles)
```

## Questions I'm Exploring

* How detailed do personas need to be to feel believable?
* What information produces the most consistent responses?
* Can simulated users provide useful feedback on ideas?
* How much variation should exist between personas?
* Can AI-generated perspectives help identify issues I might overlook on my own?

## Potential Experiments

* Generating personas from structured attributes
* Creating libraries of reusable audience archetypes
* Comparing responses from different personas
* Testing products, features, and business ideas
* Simulating interviews or discussions between personas
* Measuring consistency across multiple conversations

## Learning Goals

This project is primarily an opportunity to learn more about:

* Large language models
* Prompt engineering
* Agent and persona simulation
* Structured data design
* AI-assisted ideation
* User research methodologies

## Notes

The personas in this project are fictional and AI-generated. Any feedback they provide should be viewed as a creative thinking aid rather than real user research.

The purpose of the project is exploration, experimentation, and learning.
