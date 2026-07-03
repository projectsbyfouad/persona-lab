-- Track background group synthesis lifecycle so runs can complete after the
-- client disconnects.
--
-- Why: Group synthesis may take minutes; the HTTP request should return
--      immediately while Claude calls finish server-side.
-- How: status column drives UI polling; report stays NULL until completed.

ALTER TABLE synthesis_reports
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed'
        CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    ADD COLUMN IF NOT EXISTS error_message TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Pending runs have no report body yet.
ALTER TABLE synthesis_reports
    ALTER COLUMN report DROP NOT NULL;

-- Existing rows predate background processing — treat them as completed.
UPDATE synthesis_reports
SET status = 'completed'
WHERE status IS DISTINCT FROM 'completed'
  AND report IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_synthesis_reports_status
    ON synthesis_reports (session_id, status);

DROP TRIGGER IF EXISTS trg_synthesis_reports_updated_at ON synthesis_reports;
CREATE TRIGGER trg_synthesis_reports_updated_at
    BEFORE UPDATE ON synthesis_reports
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();
