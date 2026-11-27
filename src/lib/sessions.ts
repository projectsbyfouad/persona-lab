import { getPool } from "@/lib/db";
import type { PoolClient } from "pg";
import type {
  CreateSessionInput,
  ListSessionsOptions,
  Message,
  ResearchSession,
  SessionWithDetails,
  UpdateSessionInput,
} from "@/lib/types";

const SESSION_COLUMNS = `id, title, topic, summary, status, created_at, updated_at`;
const SESSION_LIST_COLUMNS = `${SESSION_COLUMNS}, (SELECT COUNT(*)::int FROM session_personas sp WHERE sp.session_id = research_sessions.id) AS persona_count`;
const MESSAGE_COLUMNS = `id, session_id, role, persona_id, content, model, temperature, prompt_version, input_tokens, output_tokens, created_at`;

const DEFAULT_SESSIONS_LIMIT = 50;
const MAX_SESSIONS_LIMIT = 200;
const DEFAULT_THREAD_HISTORY_LIMIT = 30;

function normalizeMessage(message: Message): Message {
  return {
    ...message,
    id: Number(message.id),
    session_id: Number(message.session_id),
    persona_id:
      message.persona_id != null ? Number(message.persona_id) : null,
  };
}

/**
 * List recent research sessions for the chat UI sidebar/history with optional search and pagination.
 */
export async function listSessions(
  options: ListSessionsOptions = {},
): Promise<ResearchSession[]> {
  const limit = Math.min(
    MAX_SESSIONS_LIMIT,
    Math.max(1, options.limit ?? DEFAULT_SESSIONS_LIMIT),
  );
  const offset = Math.max(0, options.offset ?? 0);
  const trimmedQuery = options.query?.trim() ?? "";

  if (trimmedQuery) {
    const pattern = `%${trimmedQuery}%`;
    const result = await getPool().query<ResearchSession>(
      `SELECT ${SESSION_LIST_COLUMNS}
       FROM research_sessions
       WHERE COALESCE(title, '') ILIKE $1
          OR COALESCE(topic, '') ILIKE $1
       ORDER BY updated_at DESC, id DESC
       LIMIT $2 OFFSET $3`,
      [pattern, limit, offset],
    );

    return result.rows;
  }

  const result = await getPool().query<ResearchSession>(
    `SELECT ${SESSION_LIST_COLUMNS}
     FROM research_sessions
     ORDER BY updated_at DESC, id DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset],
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
       RETURNING ${SESSION_COLUMNS}`,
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
  const [sessionResult, personaIdsResult, messagesResult] = await Promise.all([
    getPool().query<ResearchSession>(
      `SELECT ${SESSION_COLUMNS} FROM research_sessions WHERE id = $1`,
      [id],
    ),
    getPool().query<{ persona_id: number }>(
      `SELECT persona_id
       FROM session_personas
       WHERE session_id = $1
       ORDER BY persona_id ASC`,
      [id],
    ),
    getPool().query<Message>(
      `SELECT ${MESSAGE_COLUMNS}
       FROM messages
       WHERE session_id = $1
       ORDER BY created_at ASC, id ASC`,
      [id],
    ),
  ]);

  const session = sessionResult.rows[0];
  if (!session) {
    return null;
  }

  return {
    ...session,
    persona_ids: personaIdsResult.rows.map((row) => Number(row.persona_id)),
    messages: messagesResult.rows.map(normalizeMessage),
  };
}

/**
 * Lightweight session + recent thread history loader for chat turns.
 *
 * Why: Avoids loading every message across every persona three times per chat turn.
 * How: Fetches the session row, linked persona IDs, and only the last N messages
 * for the target persona thread(s) in parallel.
 */
export async function getSessionTurnContext(
  sessionId: number,
  personaIds: number[],
  historyLimit = DEFAULT_THREAD_HISTORY_LIMIT,
  executor: Pick<PoolClient, "query"> = getPool(),
): Promise<{
  session: ResearchSession;
  sessionPersonaIds: number[];
  historyByPersonaId: Map<number, Message[]>;
} | null> {
  const [sessionResult, personaIdsResult, historyResult] = await Promise.all([
    executor.query<ResearchSession>(
      `SELECT ${SESSION_COLUMNS} FROM research_sessions WHERE id = $1`,
      [sessionId],
    ),
    executor.query<{ persona_id: number }>(
      `SELECT persona_id
       FROM session_personas
       WHERE session_id = $1
       ORDER BY persona_id ASC`,
      [sessionId],
    ),
    personaIds.length > 0
       ? executor.query<Message>(
          `SELECT ${MESSAGE_COLUMNS}
           FROM (
             SELECT ${MESSAGE_COLUMNS},
                    ROW_NUMBER() OVER (
                      PARTITION BY persona_id
                      ORDER BY created_at DESC, id DESC
                    ) AS rn
             FROM messages
             WHERE session_id = $1
               AND persona_id = ANY($2::bigint[])
               AND role IN ('user', 'persona')
           ) ranked
           WHERE rn <= $3
           ORDER BY created_at ASC, id ASC`,
          [sessionId, personaIds, historyLimit],
        )
      : Promise.resolve({ rows: [] as Message[] }),
  ]);

  const session = sessionResult.rows[0];
  if (!session) {
    return null;
  }

  const historyByPersonaId = new Map<number, Message[]>();
  for (const row of historyResult.rows) {
    const message = normalizeMessage(row);
    const pid = message.persona_id != null ? Number(message.persona_id) : null;
    if (pid == null) {
      continue;
    }
    const existing = historyByPersonaId.get(pid) ?? [];
    existing.push(message);
    historyByPersonaId.set(pid, existing);
  }

  return {
    session,
    sessionPersonaIds: personaIdsResult.rows.map((row) =>
      Number(row.persona_id),
    ),
    historyByPersonaId,
  };
}

/**
 * Serialize turns for the same persona/session across processes and browser tabs.
 * The transaction-scoped advisory lock is held while history is read, the model
 * responds, and the turn pair is committed.
 */
export async function withSessionPersonaLock<T>(
  sessionId: number,
  personaId: number,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
      [`persona-chat:${sessionId}:${personaId}`],
    );
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export interface InsertMessageInput {
  sessionId: number;
  role: Message["role"];
  content: string;
  personaId?: number | null;
  model?: string | null;
  temperature?: number | null;
  promptVersion?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
}

export async function insertMessage(
  input: InsertMessageInput,
): Promise<Message> {
  const result = await getPool().query<Message>(
    `INSERT INTO messages (
       session_id, role, persona_id, content,
       model, temperature, prompt_version, input_tokens, output_tokens
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING ${MESSAGE_COLUMNS}`,
    [
      input.sessionId,
      input.role,
      input.personaId ?? null,
      input.content,
      input.model ?? null,
      input.temperature ?? null,
      input.promptVersion ?? null,
      input.inputTokens ?? null,
      input.outputTokens ?? null,
    ],
  );

  return normalizeMessage(result.rows[0]);
}

/**
 * Persist a user question and simulated persona reply in one transaction.
 *
 * Why: Prevents orphan user messages if the AI call fails before the reply is generated,
 * and bumps research_sessions.updated_at in the same round-trip.
 */
export async function insertChatTurnPair(input: {
  sessionId: number;
  personaId: number;
  userContent: string;
  personaContent: string;
  model: string;
  temperature: number;
  promptVersion: string;
  inputTokens: number | null;
  outputTokens: number | null;
}): Promise<{ userMessage: Message; personaMessage: Message }> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const pair = await insertChatTurnPairInTransaction(client, input);
    await client.query("COMMIT");
    return pair;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** Persist a chat pair inside a caller-owned transaction. */
export async function insertChatTurnPairInTransaction(
  client: PoolClient,
  input: {
    sessionId: number;
    personaId: number;
    userContent: string;
    personaContent: string;
    model: string;
    temperature: number;
    promptVersion: string;
    inputTokens: number | null;
    outputTokens: number | null;
  },
): Promise<{ userMessage: Message; personaMessage: Message }> {
  const userResult = await client.query<Message>(
    `INSERT INTO messages (session_id, role, persona_id, content)
     VALUES ($1, 'user', $2, $3)
     RETURNING ${MESSAGE_COLUMNS}`,
    [input.sessionId, input.personaId, input.userContent],
  );
  const personaResult = await client.query<Message>(
    `INSERT INTO messages (
       session_id, role, persona_id, content,
       model, temperature, prompt_version, input_tokens, output_tokens
     )
     VALUES ($1, 'persona', $2, $3, $4, $5, $6, $7, $8)
     RETURNING ${MESSAGE_COLUMNS}`,
    [
      input.sessionId,
      input.personaId,
      input.personaContent,
      input.model,
      input.temperature,
      input.promptVersion,
      input.inputTokens,
      input.outputTokens,
    ],
  );
  await client.query(
    `UPDATE research_sessions SET updated_at = NOW() WHERE id = $1`,
    [input.sessionId],
  );
  return {
    userMessage: normalizeMessage(userResult.rows[0]),
    personaMessage: normalizeMessage(personaResult.rows[0]),
  };
}

/**
 * Update session metadata such as title or topic.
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
      `SELECT ${SESSION_COLUMNS} FROM research_sessions WHERE id = $1`,
      [sessionId],
    );
    return result.rows[0] ?? null;
  }

  const result = await getPool().query<ResearchSession>(
    `UPDATE research_sessions
     SET ${fields.join(", ")}
     WHERE id = $1
     RETURNING ${SESSION_COLUMNS}`,
    values,
  );

  return result.rows[0] ?? null;
}

/**
 * Delete a research session and all linked data (cascades via FK constraints).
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

    await client.query(
      `UPDATE research_sessions SET updated_at = NOW() WHERE id = $1`,
      [sessionId],
    );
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

    await client.query(
      `UPDATE research_sessions SET updated_at = NOW() WHERE id = $1`,
      [sessionId],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return getSessionById(sessionId);
}
