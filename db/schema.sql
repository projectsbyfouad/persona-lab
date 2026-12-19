-- Persona Lab — PostgreSQL schema
--
-- What: Defines tables for personas, multi-value attributes, research sessions, and chat messages.
-- Why: Structured, queryable persona data supports filtering, comparison, and research summarization.
-- How: Reconciled automatically on every Railway start (scripts/init-db.mjs), or manually:
--      psql "$DATABASE_URL" -f db/schema.sql

-- ---------------------------------------------------------------------------
-- Schema migrations tracking
-- Records applied schema checksums/versions for deployment diagnostics.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schema_migrations (
    version     TEXT        PRIMARY KEY,
    applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- Persona tags
-- Flat, many-to-many manual organization for personas.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tags (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        TEXT        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_name_lower
    ON tags (LOWER(name));

-- ---------------------------------------------------------------------------
-- Personas
-- Core demographic and narrative fields. Structured columns are filterable;
-- narrative fields (backstory, motivations, biases) are AI-enriched.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS personas (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name                TEXT        NOT NULL,
    age                 INTEGER     CHECK (age IS NULL OR (age >= 0 AND age <= 120)),
    gender              TEXT,
    occupation          TEXT,
    location            TEXT,
    education           TEXT,
    income_bracket      TEXT,
    marital_status      TEXT,
    tech_savviness      TEXT        CHECK (tech_savviness IS NULL OR tech_savviness IN (
                            'low', 'moderate', 'high', 'expert'
                        )),
    backstory           TEXT,
    motivations         TEXT,
    biases              TEXT,
    communication_style TEXT,
    seed_key            TEXT,
    is_active           BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add seed_key while retaining any legacy folder_id until its assignments are
-- converted to tags below.
ALTER TABLE personas
    ADD COLUMN IF NOT EXISTS seed_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_personas_seed_key
    ON personas (seed_key)
    WHERE seed_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_personas_age ON personas (age);
CREATE INDEX IF NOT EXISTS idx_personas_gender ON personas (gender);
CREATE INDEX IF NOT EXISTS idx_personas_occupation ON personas (occupation);
CREATE INDEX IF NOT EXISTS idx_personas_active ON personas (is_active);

CREATE TABLE IF NOT EXISTS persona_tags (
    persona_id  BIGINT      NOT NULL REFERENCES personas (id) ON DELETE CASCADE,
    tag_id      BIGINT      NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (persona_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_persona_tags_tag
    ON persona_tags (tag_id);

-- Convert existing folder assignments to tags before removing the legacy tables.
-- Folder names become flat tags; duplicate names share one tag because tags are
-- globally reusable and a persona can now carry multiple independent labels.
DO $$
BEGIN
    IF to_regclass('public.persona_folders') IS NOT NULL THEN
        IF EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'personas'
              AND column_name = 'folder_id'
        ) THEN
            EXECUTE $migration$
                INSERT INTO tags (name)
                SELECT DISTINCT TRIM(pf.name)
                FROM persona_folders pf
                INNER JOIN personas p ON p.folder_id = pf.id
                WHERE TRIM(pf.name) <> ''
                ON CONFLICT (LOWER(name)) DO NOTHING
            $migration$;

            EXECUTE $migration$
                INSERT INTO persona_tags (persona_id, tag_id)
                SELECT p.id, t.id
                FROM personas p
                INNER JOIN persona_folders pf ON pf.id = p.folder_id
                INNER JOIN tags t ON LOWER(t.name) = LOWER(TRIM(pf.name))
                ON CONFLICT (persona_id, tag_id) DO NOTHING
            $migration$;
        END IF;

        DROP TABLE persona_folders CASCADE;
    END IF;
END;
$$;

ALTER TABLE personas DROP COLUMN IF EXISTS folder_id;

-- ---------------------------------------------------------------------------
-- Persona attributes
-- Multi-value tags per persona (values, preferences, pain points, interests, traits).
-- Why separate table: personas can have many values per category; keeps personas table narrow.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS persona_attributes (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    persona_id  BIGINT      NOT NULL REFERENCES personas (id) ON DELETE CASCADE,
    category    TEXT        NOT NULL CHECK (category IN (
                    'value', 'preference', 'pain_point', 'interest', 'trait'
                )),
    attribute   TEXT        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (persona_id, category, attribute)
);

CREATE INDEX IF NOT EXISTS idx_persona_attributes_persona ON persona_attributes (persona_id);
CREATE INDEX IF NOT EXISTS idx_persona_attributes_category ON persona_attributes (category);
CREATE INDEX IF NOT EXISTS idx_persona_attributes_lookup ON persona_attributes (category, attribute);

-- ---------------------------------------------------------------------------
-- Research sessions
-- Topic container for selected personas. Hosts independent conversation threads
-- and separate group synthesis runs (see synthesis_reports).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS research_sessions (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title       TEXT,
    topic       TEXT,
    summary     TEXT,
    status      TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_research_sessions_status ON research_sessions (status);
CREATE INDEX IF NOT EXISTS idx_research_sessions_created ON research_sessions (created_at);
CREATE INDEX IF NOT EXISTS idx_research_sessions_updated ON research_sessions (updated_at DESC);

-- ---------------------------------------------------------------------------
-- Session personas
-- Which personas participated in a given research session.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS session_personas (
    session_id  BIGINT      NOT NULL REFERENCES research_sessions (id) ON DELETE CASCADE,
    persona_id  BIGINT      NOT NULL REFERENCES personas (id) ON DELETE CASCADE,
    added_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (session_id, persona_id)
);

CREATE INDEX IF NOT EXISTS idx_session_personas_persona ON session_personas (persona_id);

-- ---------------------------------------------------------------------------
-- Messages
-- Chat history: user questions, assistant summaries, and per-persona simulated responses.
-- Channel + thread layout (Slack-style): channel messages have thread_root_id NULL;
-- thread replies share thread_root_id pointing at the persona message that opened the branch.
-- persona_id on user messages targets one persona (thread or legacy 1:1); NULL on channel broadcasts.
-- parent_message_id groups broadcast replies under the user question or chains thread messages.
-- Generation metadata columns record model, temperature, prompt_version, and token counts for reproducibility.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS messages (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id          BIGINT           NOT NULL REFERENCES research_sessions (id) ON DELETE CASCADE,
    role                TEXT             NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'persona')),
    persona_id          BIGINT           REFERENCES personas (id) ON DELETE SET NULL,
    parent_message_id   BIGINT           REFERENCES messages (id) ON DELETE SET NULL,
    thread_root_id      BIGINT           REFERENCES messages (id) ON DELETE SET NULL,
    content             TEXT             NOT NULL,
    model               TEXT,
    temperature         DOUBLE PRECISION,
    prompt_version      TEXT,
    input_tokens        INTEGER,
    output_tokens       INTEGER,
    created_at          TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
    CHECK (
        (role = 'persona' AND persona_id IS NOT NULL)
        OR (
            role = 'user'
            AND (
                persona_id IS NOT NULL
                OR (persona_id IS NULL AND parent_message_id IS NULL AND thread_root_id IS NULL)
            )
        )
        OR (role NOT IN ('user', 'persona') AND persona_id IS NULL)
    )
);

ALTER TABLE messages
    ADD COLUMN IF NOT EXISTS model TEXT,
    ADD COLUMN IF NOT EXISTS temperature DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS prompt_version TEXT,
    ADD COLUMN IF NOT EXISTS input_tokens INTEGER,
    ADD COLUMN IF NOT EXISTS output_tokens INTEGER,
    ADD COLUMN IF NOT EXISTS parent_message_id BIGINT REFERENCES messages (id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS thread_root_id BIGINT REFERENCES messages (id) ON DELETE SET NULL;

-- Upgrade messages_check from legacy "user must have persona_id" to channel-broadcast rules.
-- Why: CREATE TABLE IF NOT EXISTS leaves the old constraint on existing Railway databases.
ALTER TABLE messages
    DROP CONSTRAINT IF EXISTS messages_check;

ALTER TABLE messages
    ADD CONSTRAINT messages_check CHECK (
        (role = 'persona' AND persona_id IS NOT NULL)
        OR (
            role = 'user'
            AND (
                persona_id IS NOT NULL
                OR (
                    persona_id IS NULL
                    AND parent_message_id IS NULL
                    AND thread_root_id IS NULL
                )
            )
        )
        OR (role NOT IN ('user', 'persona') AND persona_id IS NULL)
    );

-- Redundant single-column index is covered by idx_messages_session_created (session_id, created_at).
DROP INDEX IF EXISTS idx_messages_session;
CREATE INDEX IF NOT EXISTS idx_messages_session_created ON messages (session_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_messages_session_persona_created ON messages (session_id, persona_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_messages_persona ON messages (persona_id);
CREATE INDEX IF NOT EXISTS idx_messages_thread_root ON messages (session_id, thread_root_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_messages_parent ON messages (parent_message_id);

-- ---------------------------------------------------------------------------
-- Triggers — keep updated_at in sync on row changes
-- Defined before tables that attach triggers during CREATE/upgrade below.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Synthesis reports
-- One-shot group feedback: a question posed to all session personas, their
-- individual responses, and a synthesized report. Not linked to chat messages.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS synthesis_reports (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id    BIGINT      NOT NULL REFERENCES research_sessions (id) ON DELETE CASCADE,
    question      TEXT        NOT NULL,
    report        TEXT,
    status        TEXT        NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    error_message TEXT,
    claim_version BIGINT      NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade synthesis_reports created before background processing or fencing tokens.
ALTER TABLE synthesis_reports
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed'
        CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    ADD COLUMN IF NOT EXISTS error_message TEXT,
    ADD COLUMN IF NOT EXISTS claim_version BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE synthesis_reports
    ALTER COLUMN report DROP NOT NULL;

UPDATE synthesis_reports
SET status = 'completed'
WHERE status IS DISTINCT FROM 'completed'
  AND report IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_synthesis_reports_session
    ON synthesis_reports (session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_synthesis_reports_status
    ON synthesis_reports (session_id, status);

DROP TRIGGER IF EXISTS trg_synthesis_reports_updated_at ON synthesis_reports;
CREATE TRIGGER trg_synthesis_reports_updated_at
    BEFORE UPDATE ON synthesis_reports
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS synthesis_responses (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    synthesis_report_id BIGINT      NOT NULL REFERENCES synthesis_reports (id) ON DELETE CASCADE,
    persona_id          BIGINT      NOT NULL REFERENCES personas (id) ON DELETE CASCADE,
    content             TEXT        NOT NULL,
    model               TEXT,
    temperature         DOUBLE PRECISION,
    input_tokens        INTEGER,
    output_tokens       INTEGER,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (synthesis_report_id, persona_id)
);

ALTER TABLE synthesis_responses
    ADD COLUMN IF NOT EXISTS model TEXT,
    ADD COLUMN IF NOT EXISTS temperature DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS input_tokens INTEGER,
    ADD COLUMN IF NOT EXISTS output_tokens INTEGER;

CREATE INDEX IF NOT EXISTS idx_synthesis_responses_report
    ON synthesis_responses (synthesis_report_id);

DROP TRIGGER IF EXISTS trg_personas_updated_at ON personas;
CREATE TRIGGER trg_personas_updated_at
    BEFORE UPDATE ON personas
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_research_sessions_updated_at ON research_sessions;
CREATE TRIGGER trg_research_sessions_updated_at
    BEFORE UPDATE ON research_sessions
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();
