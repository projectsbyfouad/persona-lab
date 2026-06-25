-- Allow user messages to carry a target persona_id for per-persona chat threads.
--
-- Why: Per-persona tabs require user messages to name their target persona.
-- How: Backfill legacy broadcast-era rows (user messages had NULL persona_id),
--      then replace the old check constraint. Safe to re-run on every deploy.

ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_check;

-- Legacy user messages targeted the whole session; assign the first persona reply
-- in the same conversational turn (messages before the next user message).
UPDATE messages AS user_message
SET persona_id = assigned.persona_id
FROM (
    SELECT
        user_row.id AS message_id,
        (
            SELECT persona_row.persona_id
            FROM messages AS persona_row
            WHERE persona_row.session_id = user_row.session_id
              AND persona_row.role = 'persona'
              AND persona_row.persona_id IS NOT NULL
              AND (persona_row.created_at, persona_row.id) > (user_row.created_at, user_row.id)
              AND NOT EXISTS (
                  SELECT 1
                  FROM messages AS other_user
                  WHERE other_user.session_id = user_row.session_id
                    AND other_user.role = 'user'
                    AND other_user.id <> user_row.id
                    AND (other_user.created_at, other_user.id) > (user_row.created_at, user_row.id)
                    AND (other_user.created_at, other_user.id) < (persona_row.created_at, persona_row.id)
              )
            ORDER BY persona_row.created_at, persona_row.id
            LIMIT 1
        ) AS persona_id
    FROM messages AS user_row
    WHERE user_row.role = 'user'
      AND user_row.persona_id IS NULL
) AS assigned
WHERE user_message.id = assigned.message_id
  AND assigned.persona_id IS NOT NULL;

-- Sessions with user messages but no persona replies yet — use the first linked persona.
UPDATE messages AS user_message
SET persona_id = session_persona.persona_id
FROM (
    SELECT DISTINCT ON (session_id)
        session_id,
        persona_id
    FROM session_personas
    ORDER BY session_id, persona_id
) AS session_persona
WHERE user_message.session_id = session_persona.session_id
  AND user_message.role = 'user'
  AND user_message.persona_id IS NULL;

-- Broadcast turns had one user question and many persona replies; copy the user
-- message onto each additional persona thread so history stays visible per tab.
INSERT INTO messages (session_id, role, persona_id, content, created_at)
SELECT
    user_row.session_id,
    'user',
    persona_row.persona_id,
    user_row.content,
    user_row.created_at
FROM messages AS user_row
JOIN messages AS persona_row
  ON persona_row.session_id = user_row.session_id
 AND persona_row.role = 'persona'
 AND persona_row.persona_id IS NOT NULL
 AND (persona_row.created_at, persona_row.id) > (user_row.created_at, user_row.id)
 AND NOT EXISTS (
     SELECT 1
     FROM messages AS other_user
     WHERE other_user.session_id = user_row.session_id
       AND other_user.role = 'user'
       AND other_user.id <> user_row.id
       AND (other_user.created_at, other_user.id) > (user_row.created_at, user_row.id)
       AND (other_user.created_at, other_user.id) < (persona_row.created_at, persona_row.id)
 )
WHERE user_row.role = 'user'
  AND user_row.persona_id IS NOT NULL
  AND persona_row.persona_id <> user_row.persona_id
  AND NOT EXISTS (
      SELECT 1
      FROM messages AS existing
      WHERE existing.session_id = user_row.session_id
        AND existing.role = 'user'
        AND existing.persona_id = persona_row.persona_id
        AND existing.content = user_row.content
        AND existing.created_at = user_row.created_at
  );

-- Orphan user rows with no session personas cannot satisfy the new constraint.
DELETE FROM messages
WHERE role = 'user'
  AND persona_id IS NULL;

ALTER TABLE messages ADD CONSTRAINT messages_check CHECK (
    (role IN ('user', 'persona') AND persona_id IS NOT NULL)
    OR (role NOT IN ('user', 'persona') AND persona_id IS NULL)
);
