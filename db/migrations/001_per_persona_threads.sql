-- Allow user messages to carry a target persona_id for per-persona chat threads.
-- Safe to run multiple times: drops the old constraint only when it still exists.

ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_check;

ALTER TABLE messages ADD CONSTRAINT messages_check CHECK (
    (role IN ('user', 'persona') AND persona_id IS NOT NULL)
    OR (role NOT IN ('user', 'persona') AND persona_id IS NULL)
);
