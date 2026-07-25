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
                        → GCP Vertex AI (Gemini)
```

| Component | Role |
|-----------|------|
| **Railway** | Hosts the app; provides managed Postgres and environment variable injection |
| **PostgreSQL** | Stores structured persona attributes, multi-value tags, research sessions, and chat history |
| **Vertex AI (Gemini)** | Persona generation, enrichment, simulated responses, and research summarization |
| **Chat UI** | Ask research questions; receive per-persona feedback and cross-persona summaries |

### Database

PostgreSQL is provisioned as a Railway plugin. Railway injects `DATABASE_URL` into the app service automatically.

The schema separates:

- **Structured columns** on `personas` (age, gender, occupation, etc.) for filtering and comparison
- **Multi-value attributes** in `persona_attributes` (values, preferences, pain points, interests, traits)
- **Research sessions** and **messages** for chat history and synthesized summaries

Schema source: [`db/schema.sql`](db/schema.sql)

Full setup walkthrough: [`docs/build-guide.md`](docs/build-guide.md)

#### Initialize the database

On Railway, the app runs `npm run db:init` before `npm run start` (see `railway.toml`). That applies `db/schema.sql` on every deploy and loads `db/seed.sql` when the `personas` table is empty.

To initialize manually (optional):

```bash
psql "$DATABASE_URL" -f db/schema.sql
psql "$DATABASE_URL" -f db/seed.sql
```

### Local development

```bash
cp .env.example .env   # set DATABASE_URL and VERTEX_API_KEY
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment variables

Copy [`.env.example`](.env.example) to `.env` for local development.

| Variable | Source | Purpose |
|----------|--------|---------|
| `DATABASE_URL` | Railway Postgres plugin (auto-injected) | PostgreSQL connection string |
| `VERTEX_API_KEY` | [Google Cloud Credentials](https://console.cloud.google.com/apis/credentials) (Vertex express mode) | Vertex AI authentication |
| `GEMINI_MODEL` | Optional; set in Railway or `.env` | Gemini model on Vertex AI (default: `gemini-3.5-flash`) |
| `AUTH_USERNAME` | Set in Railway Variables | Login username (required with password and secret to enable auth) |
| `AUTH_PASSWORD` | Set in Railway Variables | Login password |
| `AUTH_SECRET` | Set in Railway Variables | Random string for signing session cookies (e.g. `openssl rand -hex 32`) |

Never commit `.env` or API keys to the repository.

### Deploy to Railway

1. Push this repo to GitHub.
2. Create a new [Railway](https://railway.com) project and connect the repository.
3. Add a **PostgreSQL** plugin to the project — Railway sets `DATABASE_URL` on linked services.
4. Add the app service and set `VERTEX_API_KEY` (and optionally `GEMINI_MODEL`) in **Variables**.
5. Deploy — Railway builds the app (`npm run build`), initializes the database (`npm run db:init`), then starts it (`npm run start`).

### Project structure

```
src/app/          Next.js App Router pages and API routes
src/components/   UI components (personas, research chat)
src/lib/          Database, Vertex AI Gemini, and research orchestration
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
