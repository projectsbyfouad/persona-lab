# Persona Lab — Agent Instructions

This file consolidates all project rules and standards for Persona Lab.

---

## 1. Project Overview

Personal AI experimentation app for **synthetic user research**. Fictional personas with distinct backgrounds, motivations, preferences, and biases evaluate ideas, products, designs, and messaging.

**Not** a scientifically accurate market-research tool — feedback is a creative thinking aid, not real user research.

### Core Features

1. **Persona database** — dozens (or more) reusable personas with structured attributes (age, gender, values, preferences, pain points, etc.)
2. **Multi-provider AI integration** — Gemini, OpenAI, or Anthropic for persona generation, simulated responses, and research summarization (see [AI Integrations](#4-ai-integrations))
3. **Chat interface** — ask research questions; app queries relevant personas and returns synthesized summaries of simulated feedback

### Architecture

```
Chat UI (Next.js) → App (Railway) → PostgreSQL (Railway-managed)
                                  → AI provider (Gemini / OpenAI / Anthropic)
```

### PostgreSQL Schema

| Table | Purpose |
|-------|---------|
| `personas` | Core demographics + narrative fields (backstory, motivations, biases) |
| `persona_attributes` | Multi-value tags: value, preference, pain_point, interest, trait |
| `research_sessions` | Chat sessions with topic and LLM-generated summary |
| `session_personas` | Personas selected for a session |
| `messages` | Chat history — roles: user, assistant, system, persona |

Structured columns on `personas` are for filtering; `persona_attributes` handles many-to-many tags. Narrative fields are AI-generated but stored as plain text.

Initialize: `psql "$DATABASE_URL" -f db/schema.sql`

### Design Priorities

- Structured persona data over free-form blobs — attributes should be queryable and comparable
- Consistency experiments matter — same persona should behave plausibly across conversations
- Keep scope exploratory — favor learning (LLMs, prompt engineering, structured data) over production polish
- Secrets stay in environment variables — never commit API keys or database URLs

### When Implementing

- Follow [Git Workflow](#2-git-workflow) for all code changes (branch first, ask before commit/merge/push)
- Seed personas from structured attributes; use the configured AI provider to enrich narrative fields without losing structured columns
- Chat flows: select personas → prompt with persona context → collect responses → summarize across personas
- Document non-obvious prompt or schema decisions per [Code Documentation Standards](#5-code-documentation-standards)

---

## 2. Git Workflow

All code changes follow a branch-first workflow. Never edit directly on `main`.

### Before Editing

1. Check current branch: `git status` / `git branch --show-current`
2. If on `main`, create and switch to a feature branch:
   ```bash
   git checkout -b feature/short-description
   ```
3. Use descriptive branch names: `feature/…`, `fix/…`, `refactor/…`, `docs/…`
4. Make **all** edits on the feature branch — never commit on `main`

### When Work Is Complete

Stop and ask the user for permission at each step. Do not skip ahead.

| Step | Action | Requires user approval |
|------|--------|------------------------|
| 1 | Stage and commit on the feature branch | Yes — ask before committing |
| 2 | Merge the feature branch into `main` | Yes — ask before merging |
| 3 | Push `main` to `origin` | Yes — ask before pushing |

#### Step 1 — Commit

- Summarize what changed and propose a commit message
- Wait for explicit approval before `git add` / `git commit`
- Do not push the feature branch unless the user asks

#### Step 2 — Merge to main

After a successful commit, ask: *"Merge this branch into main?"*

```bash
git checkout main
git merge feature/short-description
```

- Resolve conflicts on the feature branch first when possible
- Never force-push `main`

#### Step 3 — Push to origin

After a successful merge, ask: *"Push main to origin?"*

```bash
git push origin main
```

- Railway auto-deploys from the connected GitHub branch after push
- Do not push unless the user approves

### Safety

- Never update git config, skip hooks, or run destructive commands unless explicitly requested
- Never commit secrets (`.env`, API keys, credentials)
- If there is nothing to commit, say so — do not create empty commits

---

## 3. Deployment (Railway)

Persona Lab runs entirely on **Railway**: a Next.js app service plus a **managed PostgreSQL** plugin in the same project.

```
GitHub push → Railway (Nixpacks build) → Next.js app → PostgreSQL (Railway-managed)
                                                    → GCP Vertex AI (Gemini)
```

### Railway Services

| Service | Role |
|---------|------|
| **App** | Next.js — built via Nixpacks (`railway.toml`), started with `npm run db:init && npm run start` |
| **Postgres** | Managed PostgreSQL — schema in `db/schema.sql`, seed in `db/seed.sql` |

Keep both services in the **same Railway project** so `DATABASE_URL` can be referenced across services.

### Environment Variables

Set in Railway Variables — never commit secrets.

| Variable | Required | Source / notes |
|----------|----------|----------------|
| `DATABASE_URL` | Yes | Reference from Postgres service, e.g. `${{Postgres.DATABASE_URL}}` |
| `AI_PROVIDER` | No | `gemini` (default), `openai`, or `anthropic` |
| Provider API key | Yes | `GEMINI_API_KEY` (or legacy `VERTEX_API_KEY`), `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY` for the selected provider |
| `AI_MODEL` | No | Model supported by selected provider; overrides provider-specific model variables |
| Provider model | No | `GEMINI_MODEL`, `OPENAI_MODEL`, or `ANTHROPIC_MODEL` fallback |
| `AUTH_USERNAME` | Prod (required) | Login username — all three `AUTH_*` vars required in production |
| `AUTH_PASSWORD` | Prod (required) | Shared login password |
| `AUTH_SECRET` | Prod (required) | Cookie signing secret (e.g. `openssl rand -hex 32`) |
| `TLS_ALLOW_CLASSICAL_KEX` | No | Set to `1` only if a peer cannot negotiate `X25519MLKEM768` (adds classical X25519 fallback) |
| `DATABASE_SSL_CA` / `DATABASE_SSL_CA_FILE` | No | Optional PEM for Postgres TLS when not in the system trust store |
| `TLS_INSECURE_SKIP_VERIFY` | No | **Never in production** — disables TLS certificate verification (local debug only) |

Local dev: copy vars into `.env` (gitignored). Auth vars are optional locally for convenience; production fails closed without them. TLS policy: `docs/post-quantum-crypto.md`.

### Database

- **Schema**: `db/schema.sql` — personas, attributes, sessions, messages, synthesis tables
- **Seed**: `db/seed.sql` — initial persona data
- **Init on every start/deploy**: `railway.toml` runs `npm run db:init && npm run start`; schema and managed starter personas are reconciled idempotently
- **Connection**: `src/lib/db.ts` — lazy pool; TLS 1.3 with hybrid KEX preference on public hosts (`lib/tls-policy.mjs`); `*.railway.internal` and localhost skip TLS

Manual init (Railway dashboard SQL editor or local `psql`, if needed):

```bash
psql "$DATABASE_URL" -f db/schema.sql
psql "$DATABASE_URL" -f db/seed.sql
```

### Deploy Flow

1. Push to the GitHub branch Railway watches (typically `main`)
2. Railway runs `npm install` → `npm run build` → `npm run db:init && npm run start`
3. Verify at the Railway-generated URL

Full walkthrough: `docs/build-guide.md`

### When Implementing

- Use `DATABASE_URL` for all DB access — no hardcoded connection strings
- Schema changes belong in `db/schema.sql`; update `scripts/init-db.mjs` if init logic changes
- Test TLS behavior when changing connection handling (`resolvePgSsl` in `lib/tls-policy.mjs`, re-exported from `src/lib/db.ts`); see `docs/post-quantum-crypto.md`

---

## 4. AI Integrations

All LLM calls go through `src/lib/ai.ts`, selected by `AI_PROVIDER` (`gemini`, `openai`, or `anthropic`; defaults to `gemini`). Do not instantiate separate clients in feature modules.

### Client & Configuration

| Item | Location | Details |
|------|----------|---------|
| Shared helper | `src/lib/ai.ts` | `generateText()` and `generateTextWithMetadata()` |
| Provider | `AI_PROVIDER` | `gemini` (default), `openai`, or `anthropic` |
| Gemini key | `GEMINI_API_KEY` | Google AI Studio; legacy `VERTEX_API_KEY` is also supported |
| OpenAI key | `OPENAI_API_KEY` | Required when `AI_PROVIDER=openai` |
| Anthropic key | `ANTHROPIC_API_KEY` | Required when `AI_PROVIDER=anthropic` |
| Model | `AI_MODEL` | Optional model override; must be supported by selected provider |
| Model fallbacks | `GEMINI_MODEL`, `OPENAI_MODEL`, `ANTHROPIC_MODEL` | Used only when `AI_MODEL` is unset |

`generateText()` accepts `system`, `messages`, `maxTokens`, `temperature`, and optional `json: true`. It keeps the same feature contract across providers and retries transient rate-limit/server errors.

### AI-Powered Features

1. **Bulk persona generation**
   - **Module**: `src/lib/persona-generation.ts`
   - **API**: `POST /api/personas/generate`
   - **UI**: `BulkPersonaGenerator`
   - **Behavior**: One JSON-mode AI call from a plain-language brief; returns 1–20 distinct personas with structured fields and attributes; validates and normalizes before DB insert
2. **Per-persona chat simulation**
   - **Module**: `src/lib/research.ts` → `runResearchTurn()`
   - **API**: `POST /api/sessions/[id]/chat`
   - **UI**: `ResearchChat`
   - **Behavior**: Each persona has its own thread. AI stays in character (first person, 2–4 sentences, no markdown). Uses persona profile + thread history + session topic. Temperature 0.8, max 1000 tokens
3. **Group synthesis**
   - **Module**: `src/lib/research.ts` → `startGroupSynthesis()` / `processGroupSynthesis()`
   - **API**: `POST /api/sessions/[id]/synthesis`
   - **UI**: `ResearchSynthesis`
   - **Behavior**: Background job — queries each session persona independently, then a second AI call synthesizes themes/agreements/disagreements across responses. Temperature 0.4, max 2000 tokens. Status tracked in `synthesis_reports` / `synthesis_responses` tables

### Prompt Conventions

- **Persona simulation**: system prompt includes `buildPersonaPromptContext()` output; never break character or mention being AI
- **Synthesis**: analyst persona — structured report with themes, risks, opportunities
- **Generation**: JSON-only output with explicit schema in system prompt; no markdown fences

### When Implementing

- Route all new LLM calls through `generateText()` in `src/lib/ai.ts`
- Keep provider/model selection in environment variables, not feature modules
- Long-running multi-persona work should use the async pattern (pending DB row + background processing), not block HTTP responses
- Document non-obvious prompt decisions per [Code Documentation Standards](#5-code-documentation-standards)
- Missing provider credentials should be reported as a clear service-configuration error

---

## 5. Code Documentation Standards

Code should include comments explaining **what** it is doing, **why**, and **how**.

### Three Layers

| Layer | Answers | When required |
|-------|---------|---------------|
| **What** | What does this code do? | Functions, classes, modules, non-obvious blocks |
| **Why** | Why does it exist? Why this approach? | Business rules, trade-offs, workarounds, constraints |
| **How** | How does it achieve the result? | Non-obvious algorithms, side effects, ordering, invariants |

Do not restate what the code literally does when names and types already make intent clear. Comments add context the code cannot express.

### When to Comment

**Always document:**
- Public APIs (functions, classes, modules, exported types)
- Business logic and domain rules
- Non-obvious algorithms, data transformations, or control flow
- Workarounds, hacks, or temporary fixes (include ticket/issue reference if available)
- Performance or security-sensitive decisions
- Side effects (I/O, mutations, external calls, state changes)

**Skip comments when:**
- A one-liner's name and types make intent obvious
- A comment would only repeat the code verbatim (e.g., `i++ // increment i`)

### Placement and Style

1. **Module/file header** — purpose and how the file fits in the system (what + why)
2. **Function/method** — docstring or block comment with what, why, and how for non-trivial logic
3. **Inline** — explain a specific line or block where why or how is not obvious

Prefer comments **above** the code they describe. Write for a future maintainer; use complete sentences; keep comments in sync with code.

### Language Conventions

| Language | Public API | Inline |
|----------|-----------|--------|
| Python | Docstrings (`"""What. Why. How."""`) | `#` above block |
| TypeScript/JavaScript | JSDoc (`/** ... */`) | `//` above block |
| Go | Godoc on exported symbols | `//` above block |
| Rust | `///` on public items | `//` above block |

Adapt to project conventions when they differ.

### Examples

```typescript
// ❌ BAD — restates the code
const buffer = items.slice(-50); // take last 50 items

// ✅ GOOD — explains why and how
// Keep only the last 50 events — the dashboard chart renders at most 50 points,
// and unbounded growth would leak memory in long-lived sessions.
const buffer = items.slice(-50);
```

```python
def calculate_discount(order, user):
    """
    Apply tier-based discount to an order total.

    Why: Gold members receive 15% off orders over $100 (loyalty program, PRD-42).
    How: Checks tier and threshold; returns discount amount, not final price.
    """
    if user.tier == "gold" and order.total > 100:
        return order.total * 0.15
    return 0
```

### Checklist Before Finishing

- [ ] Public APIs have what/why/how documentation
- [ ] Complex logic has why and how explained
- [ ] No stale or misleading comments remain
- [ ] Workarounds and non-obvious decisions are documented

---

## 6. UI, Accessibility & Frontend Standards (`**/*.{tsx,css}`)

### UI Design Standards

Persona Lab uses **Tailwind CSS v4** with no component library. Match existing patterns in `src/components/` and `src/app/` — warm, readable, research-tool aesthetic.

#### Visual Identity

| Token | Value | Usage |
|-------|-------|-------|
| Page background | `#f5f1ea` (`--background`) | Body; set in `globals.css` |
| Text | `#1c1917` (`--foreground`) | Primary copy |
| Accent | `amber-600` / `amber-700` / `amber-800` | Brand eyebrow, active tabs, focus |
| Neutrals | `stone-*` | Borders, secondary text, surfaces |
| Primary action | `bg-stone-900` → `hover:bg-stone-700` | Buttons, CTAs |

Eyebrow labels: `text-sm font-medium uppercase tracking-[0.2em] text-amber-700`.

#### Layout

- **Page container**: `mx-auto max-w-6xl px-6 py-*`
- **Header**: `border-b border-stone-200 bg-white/90 backdrop-blur`
- **Cards / panels**: `rounded-2xl border border-stone-200 bg-white p-6 shadow-sm`
- **Hero / feature blocks**: `rounded-[2rem]` for large landing sections
- **Muted info blocks**: `bg-stone-50` inside a bordered container
- **Responsive grids**: `grid gap-4 md:grid-cols-2` (or more columns at `lg`/`xl`)

Keep content width readable — use `max-w-2xl` or `max-w-3xl` on long prose.

#### Typography

| Level | Classes |
|-------|---------|
| Page title | `text-4xl font-semibold tracking-tight text-stone-900 md:text-5xl` |
| Section heading | `text-lg font-semibold text-stone-900` |
| Card title | `text-lg font-semibold text-stone-900` |
| Body | `text-sm leading-6 text-stone-600` or `text-lg leading-8` for hero |
| Field label | `text-sm font-medium text-stone-700` |
| Meta / caption | `text-xs font-medium text-stone-500` |

Use semantic HTML (`h1`–`h6`, `p`, `section`, `article`) — do not style divs as headings.

#### Interactive Elements

**Primary button** (submit, CTA):

```tsx
className="rounded-full bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-700 disabled:opacity-60"
```

**Secondary / nav link**: `rounded-full px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 hover:text-stone-900`

**Text inputs & textareas**:

```tsx
className="mt-1 block w-full rounded-xl border border-stone-300 px-3 py-2 text-stone-900 shadow-sm focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
```

**Tabs** (underline style): active `border-b-2 border-amber-600 text-amber-800`; inactive `border-transparent text-stone-500 hover:border-stone-200 hover:text-stone-700`.

Global `:focus-visible` outline is defined in `globals.css` (`#d97706`). Do not remove focus styles; supplement with Tailwind focus rings on form fields.

#### Content & Messaging

- Tone: clear, practical, exploratory — not marketing hype
- Disclaim synthetic nature of feedback where context warrants (see home page copy)
- Prefer sentence-case labels; reserve ALL CAPS for small eyebrow text only
- Loading states: use ellipsis (`Signing in…`, `Sending…`) and `disabled` on buttons

#### Do / Don't

**Do:**
- Reuse stone/amber palette and rounded-xl/full radii consistently
- Use `transition` on hover/focus color changes
- Keep spacing rhythmic (`space-y-4`, `space-y-6`, `mt-4`, `gap-4`)

**Don't:**
- Introduce new accent colors or a UI framework without discussion
- Use sharp corners (`rounded-none`) or heavy shadows
- Hardcode colors outside the stone/amber system except in `globals.css` tokens
- Style links with underlines globally (base styles remove them; use context-appropriate treatment)

#### UI Checklist

- [ ] Matches stone/amber palette and existing component patterns
- [ ] Semantic HTML with appropriate heading hierarchy
- [ ] Responsive at `md` breakpoint minimum
- [ ] Interactive states: hover, focus, disabled
- [ ] New global tokens added to `globals.css`, not scattered inline

---

### Accessibility Best Practices

Target **WCAG 2.1 AA** for all user-facing UI. Accessibility is not optional polish — it is part of shipping UI in this project.

#### Document & Page Structure

- Root layout sets `<html lang="en">` and `<main id="main-content">`
- Include a **skip link** as the first focusable element (see `src/app/layout.tsx`)
- One `<h1>` per page; descend heading levels without skipping
- Landmark regions: `<header>`, `<nav>`, `<main>`, `<section>` with headings where appropriate

#### Keyboard & Focus

Global focus ring lives in `globals.css` for `:focus-visible` on links, buttons, and form controls. Preserve it.

- Every interactive element must be reachable and operable by keyboard
- Custom widgets (tabs, dropdowns, toggles) need keyboard support — at minimum **Escape** to dismiss and expected arrow/tab behavior
- Never use `outline-none` without a visible replacement (`focus:ring-*`, `:focus-visible`)
- Tab order should follow visual reading order; avoid positive `tabIndex` values

#### Forms

- Every input needs an associated `<label htmlFor="...">` or an `sr-only` label when the purpose is visually obvious
- Group related fields; surface validation errors with `role="alert"` so screen readers announce them
- Use appropriate `type`, `autoComplete`, and `required` attributes
- Disable submit buttons during async operations; expose loading state in button text

```tsx
// ✅ GOOD — labeled input + announced error
<label htmlFor="username" className="block text-sm font-medium text-stone-700">
  Username
</label>
<input id="username" name="username" type="text" autoComplete="username" required />
{error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
```

#### Tabs & Navigation

Follow the pattern in `ResearchChat.tsx` and `ResearchHub.tsx`:

```tsx
<div role="tablist" aria-label="Session mode">
  <button
    type="button"
    role="tab"
    id="session-tab-conversations"
    aria-selected={isActive}
    aria-controls="session-mode-conversations"
  >
    Conversations
  </button>
</div>
<div role="tabpanel" id="session-mode-conversations" aria-labelledby="session-tab-conversations">
  …
</div>
```

- `<nav>` elements need `aria-label` (e.g. `aria-label="Main navigation"`)
- Icon-only buttons require `aria-label` describing the action

#### Custom Controls

For dropdowns and multi-selects (see `PersonaFilterMultiSelect.tsx`):

- Toggle: `aria-haspopup="listbox"`, `aria-expanded`, `aria-controls`
- List: `role="listbox"`, `aria-multiselectable` when applicable, `aria-label`
- Options: `role="option"`, `aria-selected`
- Decorative chevrons: `aria-hidden`

#### Color & Content

- Do not rely on color alone for state (pair with text, icons, or borders)
- Maintain readable contrast: stone-600+ on white for body text; white on stone-900 for primary buttons
- Links in prose must be distinguishable (underline or clear color shift via `MessageContent` link classes)
- Support zoom to 200% without horizontal scroll on primary layouts

#### Motion & Media

- Respect `prefers-reduced-motion` when adding animations
- Images need meaningful `alt` text; decorative images use `alt=""`

#### Accessibility Checklist

- [ ] Keyboard-only path works for all interactions
- [ ] Visible focus indicator on every focusable control
- [ ] Labels, names, and roles expose purpose to assistive tech
- [ ] Dynamic errors/status use `role="alert"` or `aria-live` appropriately
- [ ] Tabs, dialogs, and menus follow ARIA authoring practices
- [ ] No information conveyed by color alone

---

### Navigation (Navbar & Sidebar) Design Mandates

1. **Structure & Layout Rules**
   - **Fixed Position & Elevation**: Desktop navbars/headers must remain pinned to the top of the viewport (`sticky` or `fixed`). Use a subtle shadow, border-bottom, or a glassmorphism effect (`backdrop-blur` with a semi-transparent background) to separate the navigation from the scrolling page content.
   - **Sidebar Scroll Behavior**: If a sidebar contains many links, make the link container scrollable independently of the main page, and apply custom-scroll styling. Never allow the navigation to overflow and create a global browser scrollbar.
   - **Logo/Home Link**: The logo or brand mark must always act as a link to the homepage, show a pointer cursor on hover, and have a clear focus state.
2. **Interactive States & Visual Hierarchy**
   - **Active States (The "You Are Here" indicator)**: Navigation links must clearly show the active route. Use a high-contrast indicator (underline, left-border bar for sidebars, or background pill capsule) and a distinct color weight (e.g., bold or high-contrast text) compared to inactive siblings.
   - **Hover/Focus States**: Every link must have a smooth hover transition (slight background shift, text color change, or subtle slide-in) and a high-visibility focus ring around active nav links for keyboard accessibility.
   - **User Profile/Dropdown Menus**: Dropdown arrows must rotate smoothly (180 degrees) when opened. The dropdown menu must be absolutely positioned, utilize `z-index` to sit above all content, and close automatically when a click occurs outside of it or when `Escape` is pressed.
3. **Destructive Actions in Navigation**
   - **Sign Out/Log Out Placement**: Always place "Sign Out" or "Log Out" at the very bottom of a sidebar, or as the last, separated option in a header dropdown. Separate it from standard navigation links using a physical visual divider line, and style it with a muted, destructive, or warning color tone (e.g., muted red hover state).
4. **Mobile Responsiveness & Gestures**
   - **Hamburger / Toggle Animation**: Animate the hamburger icon smoothly into an "X" shape when clicked (using CSS or lightweight transitions).
   - **Mobile Menu Drawer**: Slide in from the side or overlay from the top with a smooth easing animation. Display a semi-transparent backdrop overlay over the main page (clicking the backdrop must close the menu). Ensure touch targets for mobile nav links are a minimum of 48x48px.
   - **Focus Trapping**: When the mobile drawer is open, trap keyboard focus within the navigation menu and prevent background page scrolling.
5. **Collapsible Sidebar Behavior (if Desktop Sidebar exists)**
   - **Collapse/Expand Trigger**: Include a clear, easily clickable button to collapse the sidebar into an "icon-only" state or expand it to full width.
   - **Tooltips**: In the collapsed (icon-only) state, hovering over any sidebar icon must trigger a clean, CSS-styled tooltip showing the link's label. Icons must never be left unlabelled.
   - **Content Adaptation**: Transitioning the sidebar width must animate smoothly and push/resize the main content container fluidly, without causing content layout shifts or visual clipping.

---

### Content Management & Interaction Polish Mandates

1. **Full CRUD Lifecycle Required**: Whenever a "Create" or "Add" feature is built for any data type, scaffold Edit/Update (accessible edit icon/button on every list item and detail view), Delete/Remove (delete icon/button on every list item and detail view, even for MVP/prototype code), and Bulk Actions (checkboxes for multi-select delete/archive on list/table views if multiple items will exist) in the same pass unless explicitly told otherwise.
2. **NO Native Browser Dialogs**: Strictly forbidden: `window.confirm()`, `window.alert()`, and `window.prompt()`.
   - Destructive actions (delete, remove, revoke, sign out) MUST trigger a custom-styled confirmation Modal/Dialog component matching the app's design system.
   - Notifications (success, error, warning) MUST use an in-app Toast/Snackbar component, not `alert()`.
   - If no Modal or Toast component exists yet in the codebase, create a reusable one rather than reaching for native browser APIs.
3. **Destructive & Sensitive Action Styling**:
   - **Delete/Remove/Revoke**: Red text or red background (e.g., `text-red-600` or `variant="destructive"`).
   - **Sign Out/Log Out**: Visually separated from other menu items (e.g., divider line above it) with a muted or warning color.
   - **Irreversible actions** (e.g., "Delete Account", "Clear All Data"): Require a heavier confirmation step (modal requiring typing the item's name, or double-confirmation click).
4. **Custom Scrollbar Styling**: Any scrollable container (modals, sidebars, chat windows, dropdown menus, long lists) must include custom scrollbar styling consistent with the app's theme (e.g., via `scrollbar-width`, `::-webkit-scrollbar`, or a Tailwind scrollbar plugin).
5. **Other Commonly Skipped Details**:
   - **Empty inputs/textareas**: Always include a `placeholder` with helpful example text, not just a label.
   - **Character limits**: If a field has a max length, show a live character counter.
   - **Copy-to-clipboard actions**: Include a brief visual confirmation (icon swap or tooltip "Copied!").
   - **Favicons & Page Titles**: Dynamic page titles should update based on context (e.g., "Editing: [Item Name]").
   - **Focus trapping**: Modals must trap focus and close on `Escape` key press or backdrop click.

---

### UI/UX & Code Quality Mandates

1. **No Shortcuts or Placeholders**: NEVER write placeholder comments (`// TODO`, `// ... rest of your code ...`, `// implement later`). Always output complete, fully functional code blocks.
2. **Interactive States & Micro-interactions**: Every interactive element (buttons, cards, links, inputs) MUST define hover, focus, active/pressed, and disabled (`opacity`, `cursor: not-allowed`, prevented click) states.
3. **State Transitions & Motion**: Elements must not abruptly "pop" in or out. Use smooth CSS transitions (`transition: all 0.2s ease-in-out`) or lightweight animation utilities; modals, dropdowns, and collapsible sections must glide smoothly.
4. **Async & Loading States**: Provide immediate visual feedback (spinner, skeleton loader, or "saving..." button state), disable buttons to prevent double-submissions, and handle success/failure explicitly (toasts, inline errors, or checkmarks).
5. **Responsive Design & Touch Targets**: Mobile-first and responsive without horizontal scrolling; touch/click targets must be a minimum of 48x48px on mobile layouts.
