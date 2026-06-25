-- Independent group synthesis reports (not tied to conversation messages).
--
-- Why: Sessions can host both manual persona chats and separate one-shot group
--      feedback runs under the same topic without sharing message history.
-- How: Each run stores the research question, per-persona responses, and the
--      synthesized report in dedicated tables.

CREATE TABLE IF NOT EXISTS synthesis_reports (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id  BIGINT      NOT NULL REFERENCES research_sessions (id) ON DELETE CASCADE,
    question    TEXT        NOT NULL,
    report      TEXT        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_synthesis_reports_session
    ON synthesis_reports (session_id, created_at DESC);

CREATE TABLE IF NOT EXISTS synthesis_responses (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    synthesis_report_id BIGINT      NOT NULL REFERENCES synthesis_reports (id) ON DELETE CASCADE,
    persona_id          BIGINT      NOT NULL REFERENCES personas (id) ON DELETE CASCADE,
    content             TEXT        NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (synthesis_report_id, persona_id)
);

CREATE INDEX IF NOT EXISTS idx_synthesis_responses_report
    ON synthesis_responses (synthesis_report_id);
