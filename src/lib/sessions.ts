import { getPool } from "@/lib/db";
import type {
  CreateSessionInput,
  Message,
  ResearchSession,
  SessionWithDetails,
  UpdateSessionInput,
} from "@/lib/types";

/**
 * List recent research sessions for the chat UI sidebar/history.
 */
export async function listSessions(): Promise<ResearchSession[]> {
  const result = await getPool().query<ResearchSession>(
    `SELECT *
     FROM research_sessions
     ORDER BY updated_at DESC
     LIMIT 50`,
  );

  return result.rows;
}

/**
 * Create a session and link the personas that will participate in the research chat.
 */
export async function createSession(
  input: CreateSessionInput,
): Promise<ResearchSession> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    const sessionResult = await client.query<ResearchSession>(
      `INSERT INTO research_sessions (title, topic)
       VALUES ($1, $2)
       RETURNING *`,
      [input.title ?? null, input.topic ?? null],
    );

    const session = sessionResult.rows[0];

    for (const personaId of input.personaIds) {
      await client.query(
        `INSERT INTO session_personas (session_id, persona_id)
         VALUES ($1, $2)`,
        [session.id, personaId],
      );
    }

    await client.query("COMMIT");
    return session;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Load a session with linked persona ids and full message history.
 */
export async function getSessionById(
  id: number,
): Promise<SessionWithDetails | null> {
  const sessionResult = await getPool().query<ResearchSession>(
    `SELECT * FROM research_sessions WHERE id = $1`,
    [id],
  );

  const session = sessionResult.rows[0];
  if (!session) {
    return null;
  }

  const personaIdsResult = await getPool().query<{ persona_id: number }>(
    `SELECT persona_id
     FROM session_personas
     WHERE session_id = $1
     ORDER BY persona_id ASC`,
    [id],
  );

  const messagesResult = await getPool().query<Message>(
    `SELECT *
     FROM messages
     WHERE session_id = $1
     ORDER BY created_at ASC, id ASC`,
    [id],
  );

  return {
    ...session,
    persona_ids: personaIdsResult.rows.map((row) => row.persona_id),
    messages: messagesResult.rows,
  };
}

export async function insertMessage(input: {
  sessionId: number;
  role: Message["role"];
  content: string;
  personaId?: number | null;
}): Promise<Message> {
  const result = await getPool().query<Message>(
    `INSERT INTO messages (session_id, role, persona_id, content)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [
      input.sessionId,
      input.role,
      input.personaId ?? null,
      input.content,
    ],
  );

  return result.rows[0];
}

/**
 * Update session metadata such as title or topic.
 *
 * Why: Researchers rename sessions as the focus of a study evolves.
 * How: Partial update — only provided fields are written.
 */
export async function updateSession(
  sessionId: number,
  input: UpdateSessionInput,
): Promise<ResearchSession | null> {
  const fields: string[] = [];
  const values: unknown[] = [sessionId];
  let paramIndex = 2;

  if (input.title !== undefined) {
    fields.push(`title = $${paramIndex++}`);
    values.push(input.title);
  }

  if (input.topic !== undefined) {
    fields.push(`topic = $${paramIndex++}`);
    values.push(input.topic);
  }

  if (fields.length === 0) {
    const result = await getPool().query<ResearchSession>(
      `SELECT * FROM research_sessions WHERE id = $1`,
      [sessionId],
    );
    return result.rows[0] ?? null;
  }

  const result = await getPool().query<ResearchSession>(
    `UPDATE research_sessions
     SET ${fields.join(", ")}
     WHERE id = $1
     RETURNING *`,
    values,
  );

  return result.rows[0] ?? null;
}

/**
 * Delete a research session and all linked data (cascades via FK constraints).
 *
 * Why: Researchers need to remove abandoned or mistaken sessions from history.
 * How: Single DELETE on research_sessions; session_personas, messages, and
 * synthesis data are removed by ON DELETE CASCADE.
 */
export async function deleteSession(sessionId: number): Promise<boolean> {
  const result = await getPool().query<{ id: number }>(
    `DELETE FROM research_sessions WHERE id = $1 RETURNING id`,
    [sessionId],
  );

  return result.rowCount !== null && result.rowCount > 0;
}

/**
 * Link additional personas to an existing research session.
 *
 * Why: Studies often expand — researchers may want more perspectives mid-session.
 * How: Inserts into session_personas with ON CONFLICT DO NOTHING so re-adding
 * an already-linked persona is a no-op; returns the refreshed session details.
 */
export async function addSessionPersonas(
  sessionId: number,
  personaIds: number[],
): Promise<SessionWithDetails | null> {
  const session = await getSessionById(sessionId);
  if (!session) {
    return null;
  }

  if (personaIds.length === 0) {
    return session;
  }

  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    for (const personaId of personaIds) {
      await client.query(
        `INSERT INTO session_personas (session_id, persona_id)
         VALUES ($1, $2)
         ON CONFLICT (session_id, persona_id) DO NOTHING`,
        [sessionId, personaId],
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return getSessionById(sessionId);
}

/**
 * Unlink personas from an existing research session.
 *
 * Why: Studies may shrink — researchers may remove a perspective mid-session.
 * How: Deletes from session_personas; requires at least one persona remain.
 */
export async function removeSessionPersonas(
  sessionId: number,
  personaIds: number[],
): Promise<SessionWithDetails | null> {
  const session = await getSessionById(sessionId);
  if (!session) {
    return null;
  }

  if (personaIds.length === 0) {
    return session;
  }

  const remainingCount = session.persona_ids.filter(
    (id) => !personaIds.includes(id),
  ).length;

  if (remainingCount === 0) {
    throw new Error("A session must include at least one persona");
  }

  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    for (const personaId of personaIds) {
      await client.query(
        `DELETE FROM session_personas
         WHERE session_id = $1 AND persona_id = $2`,
        [sessionId, personaId],
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return getSessionById(sessionId);
}
