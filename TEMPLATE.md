# Deploy Persona Lab on Railway

**Persona Lab** is a personal experimentation app for synthetic user research: fictional personas react to your questions, and the app synthesizes themes across them. Feedback is a creative thinking aid, not real market research.

**License:** Source-available — see [`LICENSE`](LICENSE) in this repository. Not open source: you may deploy unmodified copies for your own use; modification and redistribution are not permitted without permission.

## What you get

- **Next.js** app service (built with Nixpacks/Railpack from this repo)
- **PostgreSQL** for personas, research sessions, and chat history
- **Automatic database init** on start (idempotent PostgreSQL schema)
- **Multi-provider AI** — Gemini (default), OpenAI, or Anthropic (your API keys)

## Before you deploy

Prepare:

1. An API key for your chosen AI provider ([Google AI Studio](https://aistudio.google.com/apikey), [OpenAI](https://platform.openai.com/api-keys), or [Anthropic](https://console.anthropic.com/settings/keys))
2. A login username, password, and a random `AUTH_SECRET` (`openssl rand -hex 32`)

Deployments **require** all three `AUTH_*` variables; the app will not serve traffic without them.

## After deploy

1. Open your Railway URL and sign in.
2. Visit **Personas** and generate your first set of personas.
3. Start a **Research** session and ask a question.

Detailed maintainer and variable reference: [`docs/railway-template.md`](docs/railway-template.md).
