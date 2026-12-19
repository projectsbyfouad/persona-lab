import { ApiError } from "@/lib/api-validation";
import { getPool } from "@/lib/db";
import type { Pool, PoolClient } from "pg";
import type {
  CreateSessionInput,
  ListSessionsOptions,
  Message,
  ResearchSession,
  SessionWithDetails,
  UpdateSessionInput,
} from "@/lib/types";
import { buildPersonaTurnHistory } from "@/lib/turn-history";

const SESSION_COLUMNS = `id, title, topic, summary, status, created_at, updated_at`;
const SESSION_LIST_COLUMNS = `${SESSION_COLUMNS}, (SELECT COUNT(*)::int FROM session_personas sp WHERE sp.session_id = research_sessions.id) AS persona_count`;
const MESSAGE_COLUMNS = `id, session_id, role, persona_id, parent_message_id, thread_root_id, content, model, temperature, prompt_version, input_tokens, output_tokens, created_at`;

const DEFAULT_SESSIONS_LIMIT = 50;
const MAX_SESSIONS_LIMIT = 200;
const DEFAULT_THREAD_HISTORY_LIMIT = 30;

function normalizeSession(session: ResearchSession): ResearchSession {
  return {
    ...session,
    id: Number(session.id),
    ...(session.persona_count !== undefined
      ? { persona_count: Number(session.persona_count) }
      : {}),
  };
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function normalizeMessage(message: Message): Message {
  return {
    ...message,
    id: Number(message.id),
    session_id: Number(message.session_id),
    persona_id:
      message.persona_id != null ? Number(message.persona_id) : null,
    parent_message_id:
      message.parent_message_id != null
        ? Number(message.parent_message_id)
        : null,
    thread_root_id:
      message.thread_root_id != null ? Number(message.thread_root_id) : null,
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
    Math.max(1, Math.trunc(options.limit ?? DEFAULT_SESSIONS_LIMIT)),
  );
  const offset = Math.max(0, Math.trunc(options.offset ?? 0));
  const trimmedQuery = options.query?.trim() ?? "";

  if (trimmedQuery) {
    const pattern = `%${escapeIlikePattern(trimmedQuery)}%`;
    const result = await getPool().query<ResearchSession>(
      `SELECT ${SESSION_LIST_COLUMNS}
       FROM research_sessions
       WHERE COALESCE(title, '') ILIKE $1 ESCAPE '\\'
          OR COALESCE(topic, '') ILIKE $1 ESCAPE '\\'
       ORDER BY updated_at DESC, id DESC
       LIMIT $2 OFFSET $3`,
      [pattern, limit, offset],
    );

    return result.rows.map(normalizeSession);
  }

  const result = await getPool().query<ResearchSession>(
    `SELECT ${SESSION_LIST_COLUMNS}
     FROM research_sessions
     ORDER BY updated_at DESC, id DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset],
  );

  return result.rows.map(normalizeSession);
}

/**
 * Create a session and link the personas that will participate in the research chat.
 *
 * Why: Acquires FOR SHARE locks on active persona rows in ascending ID order so
 * deleted/inactive personas cannot be linked and concurrent deletePersona() calls
 * cannot soft-delete a persona mid-session-creation.
 */
export async function createSession(
  input: CreateSessionInput,
): Promise<ResearchSession> {
  const uniquePersonaIds = Array.from(new Set(input.personaIds)).sort(
    (a, b) => a - b,
  );
  if (uniquePersonaIds.length === 0) {
    throw new ApiError(400, "Select at least one persona");
  }

  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    const activePersonas = await client.query<{ id: number }>(
      `SELECT id
       FROM personas
       WHERE id = ANY($1::bigint[]) AND is_active = TRUE
       ORDER BY id ASC
       FOR SHARE`,
      [uniquePersonaIds],
    );
    if (activePersonas.rows.length !== uniquePersonaIds.length) {
      throw new ApiError(
        400,
        "One or more selected personas could not be found",
      );
    }

    const sessionResult = await client.query<ResearchSession>(
      `INSERT INTO research_sessions (title, topic)
       VALUES ($1, $2)
       RETURNING ${SESSION_COLUMNS}`,
      [input.title, input.topic ?? null],
    );

    const session = normalizeSession(sessionResult.rows[0]);

    for (const personaId of uniquePersonaIds) {
      await client.query(
        `INSERT INTO session_personas (session_id, persona_id)
         VALUES ($1, $2)
         ON CONFLICT (session_id, persona_id) DO NOTHING`,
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
 * Load lightweight session metadata (without loading chat messages).
 *
 * Why: Endpoints like synthesis PDF export only need the session title and
 * should not pay to load every chat message in the session.
 */
export async function getSessionMetaById(
  id: number,
): Promise<ResearchSession | null> {
  const result = await getPool().query<ResearchSession>(
    `SELECT ${SESSION_COLUMNS} FROM research_sessions WHERE id = $1`,
    [id],
  );
  return result.rows[0] ? normalizeSession(result.rows[0]) : null;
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
    ...normalizeSession(session),
    persona_ids: personaIdsResult.rows.map((row) => Number(row.persona_id)),
    messages: messagesResult.rows.map(normalizeMessage),
  };
}

/**
 * Lightweight session + recent thread history loader for chat turns.
 *
 * Why: Avoids loading unrelated sessions, and channel prompts need broadcast
 * questions that are stored with a null persona id.
 * How: Reads the session, its persona ids, and candidate messages, then
 * buildPersonaTurnHistory keeps the last N lines for each persona. Pool reads
 * run in parallel; a transaction client runs them one at a time.
 */
export interface SessionTurnContextOptions {
  historyLimit?: number;
  /** When set, load history for this thread branch instead of the main channel. */
  threadRootId?: number | null;
  /**
   * Broadcast user message this turn is answering. Excluded from history so the
   * prompt does not repeat it, and newer broadcasts are excluded too.
   */
  beforeMessageId?: number | null;
}

export async function getSessionTurnContext(
  sessionId: number,
  personaIds: number[],
  options: SessionTurnContextOptions | number = {},
  executor: Pick<PoolClient, "query"> = getPool(),
): Promise<{
  session: ResearchSession;
  sessionPersonaIds: number[];
  historyByPersonaId: Map<number, Message[]>;
} | null> {
  const resolvedOptions: SessionTurnContextOptions =
    typeof options === "number" ? { historyLimit: options } : options;
  const historyLimit =
    resolvedOptions.historyLimit ?? DEFAULT_THREAD_HISTORY_LIMIT;
  const threadRootId = resolvedOptions.threadRootId ?? null;
  const beforeMessageId = resolvedOptions.beforeMessageId ?? null;

  // A pool can run these reads concurrently. A transaction client cannot —
  // node-pg allows one query at a time per client, and overlapping queries
  // corrupt the connection.
  const [sessionResult, personaIdsResult, historyResult] =
    await queryTurnContext(
      executor,
      sessionId,
      personaIds,
      threadRootId,
    );

  const session = sessionResult.rows[0];
  if (!session) {
    return null;
  }

  const normalizedHistory = historyResult.rows.map(normalizeMessage);
  const historyByPersonaId = new Map<number, Message[]>();
  for (const personaId of personaIds) {
    historyByPersonaId.set(
      personaId,
      buildPersonaTurnHistory(normalizedHistory, personaId, {
        threadRootId,
        beforeMessageId,
        limit: historyLimit,
      }),
    );
  }

  return {
    session: normalizeSession(session),
    sessionPersonaIds: personaIdsResult.rows.map((row) =>
      Number(row.persona_id),
    ),
    historyByPersonaId,
  };
}

type QueryExecutor = Pick<PoolClient, "query">;

function executorSupportsConcurrentQueries(
  executor: QueryExecutor,
): executor is Pool {
  return "totalCount" in executor;
}

/**
 * Load the three turn-context reads, in parallel only when the executor is a pool.
 */
async function queryTurnContext(
  executor: QueryExecutor,
  sessionId: number,
  personaIds: number[],
  threadRootId: number | null,
) {
  const loadSession = () =>
    executor.query<ResearchSession>(
      `SELECT ${SESSION_COLUMNS} FROM research_sessions WHERE id = $1`,
      [sessionId],
    );
  const loadPersonas = () =>
    executor.query<{ persona_id: number }>(
      `SELECT persona_id
       FROM session_personas
       WHERE session_id = $1
       ORDER BY persona_id ASC`,
      [sessionId],
    );
  const loadHistory = () =>
    personaIds.length > 0
      ? executor.query<Message>(
          `SELECT ${MESSAGE_COLUMNS}
           FROM messages
           WHERE session_id = $1
             AND role IN ('user', 'persona')
             AND (
               persona_id = ANY($2::bigint[])
               OR (
                 role = 'user'
                 AND persona_id IS NULL
                 AND thread_root_id IS NULL
               )
               OR (
                 $3::bigint IS NOT NULL
                 AND (id = $3 OR thread_root_id = $3)
               )
             )
           ORDER BY created_at ASC, id ASC`,
          [sessionId, personaIds, threadRootId],
        )
      : Promise.resolve({ rows: [] as Message[] });

  if (executorSupportsConcurrentQueries(executor)) {
    return Promise.all([loadSession(), loadPersonas(), loadHistory()]);
  }

  const sessionResult = await loadSession();
  const personaIdsResult = await loadPersonas();
  const historyResult = await loadHistory();
  return [sessionResult, personaIdsResult, historyResult] as const;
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
  parentMessageId?: number | null;
  threadRootId?: number | null;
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
       session_id, role, persona_id, parent_message_id, thread_root_id, content,
       model, temperature, prompt_version, input_tokens, output_tokens
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING ${MESSAGE_COLUMNS}`,
    [
      input.sessionId,
      input.role,
      input.personaId ?? null,
      input.parentMessageId ?? null,
      input.threadRootId ?? null,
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

export interface ChatTurnPairInput {
  sessionId: number;
  personaId: number;
  userContent: string;
  personaContent: string;
  model: string;
  temperature: number;
  promptVersion: string;
  inputTokens: number | null;
  outputTokens: number | null;
  parentMessageId?: number | null;
  threadRootId?: number | null;
  /** Channel broadcast uses one user row for everyone (persona_id null). */
  channelBroadcastUser?: boolean;
}

/** Persist a chat pair inside a caller-owned transaction. */
export async function insertChatTurnPairInTransaction(
  client: PoolClient,
  input: ChatTurnPairInput,
): Promise<{ userMessage: Message; personaMessage: Message }> {
  const userPersonaId = input.channelBroadcastUser ? null : input.personaId;

  const userResult = await client.query<Message>(
    `INSERT INTO messages (
       session_id, role, persona_id, parent_message_id, thread_root_id, content
     )
     VALUES ($1, 'user', $2, $3, $4, $5)
     RETURNING ${MESSAGE_COLUMNS}`,
    [
      input.sessionId,
      userPersonaId,
      input.parentMessageId ?? null,
      input.threadRootId ?? null,
      input.userContent,
    ],
  );
  const userMessage = normalizeMessage(userResult.rows[0]);

  const personaParentId = input.channelBroadcastUser
    ? userMessage.id
  : (input.parentMessageId ?? userMessage.id);

  const personaResult = await client.query<Message>(
    `INSERT INTO messages (
       session_id, role, persona_id, parent_message_id, thread_root_id, content,
       model, temperature, prompt_version, input_tokens, output_tokens
     )
     VALUES ($1, 'persona', $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING ${MESSAGE_COLUMNS}`,
    [
      input.sessionId,
      input.personaId,
      personaParentId,
      input.threadRootId ?? null,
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
    userMessage,
    personaMessage: normalizeMessage(personaResult.rows[0]),
  };
}

/**
 * Insert a single channel broadcast user question shared by all persona replies.
 *
 * Why: Slack-style "message everyone" is one line in the channel, not N duplicate user rows.
 */
export async function insertChannelBroadcastUserMessage(
  client: PoolClient,
  sessionId: number,
  userContent: string,
): Promise<Message> {
  const userResult = await client.query<Message>(
    `INSERT INTO messages (session_id, role, persona_id, content)
     VALUES ($1, 'user', NULL, $2)
     RETURNING ${MESSAGE_COLUMNS}`,
    [sessionId, userContent],
  );
  await client.query(
    `UPDATE research_sessions SET updated_at = NOW() WHERE id = $1`,
    [sessionId],
  );
  return normalizeMessage(userResult.rows[0]);
}

/**
 * Remove a channel broadcast and any replies already stored under it.
 *
 * Why: The shared user row is committed before persona calls finish. If those
 * calls fail, leaving the question (or a subset of replies) makes the client
 * think the send failed while the database kept a partial turn.
 * How: Deletes child replies first so the parent FK does not null them out,
 * then deletes the broadcast user row.
 */
export async function deleteChannelBroadcastTurn(
  sessionId: number,
  userMessageId: number,
): Promise<void> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    // Delete any thread replies opened on partial broadcast replies before removing
    // the broadcast replies themselves so ON DELETE SET NULL cannot orphan thread
    // messages into the main channel.
    await client.query(
      `DELETE FROM messages
       WHERE session_id = $1
         AND thread_root_id IN (
           SELECT id
           FROM messages
           WHERE session_id = $1
             AND parent_message_id = $2
             AND thread_root_id IS NULL
         )`,
      [sessionId, userMessageId],
    );
    await client.query(
      `DELETE FROM messages
       WHERE session_id = $1
         AND parent_message_id = $2
         AND thread_root_id IS NULL`,
      [sessionId, userMessageId],
    );
    await client.query(
      `DELETE FROM messages
       WHERE session_id = $1
         AND id = $2
         AND role = 'user'
         AND persona_id IS NULL`,
      [sessionId, userMessageId],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** Insert one persona reply under an existing channel broadcast user message. */
export async function insertPersonaReplyInTransaction(
  client: PoolClient,
  input: {
    sessionId: number;
    personaId: number;
    parentMessageId: number;
    personaContent: string;
    model: string;
    temperature: number;
    promptVersion: string;
    inputTokens: number | null;
    outputTokens: number | null;
    threadRootId?: number | null;
  },
): Promise<Message> {
  const personaResult = await client.query<Message>(
    `INSERT INTO messages (
       session_id, role, persona_id, parent_message_id, thread_root_id, content,
       model, temperature, prompt_version, input_tokens, output_tokens
     )
     VALUES ($1, 'persona', $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING ${MESSAGE_COLUMNS}`,
    [
      input.sessionId,
      input.personaId,
      input.parentMessageId,
      input.threadRootId ?? null,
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
  return normalizeMessage(personaResult.rows[0]);
}

/** Load a message by id scoped to a session (for validating thread roots). */
export async function getSessionMessageById(
  sessionId: number,
  messageId: number,
  executor: QueryExecutor = getPool(),
): Promise<Message | null> {
  const result = await executor.query<Message>(
    `SELECT ${MESSAGE_COLUMNS}
     FROM messages
     WHERE session_id = $1 AND id = $2`,
    [sessionId, messageId],
  );
  return result.rows[0] ? normalizeMessage(result.rows[0]) : null;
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
    return result.rows[0] ? normalizeSession(result.rows[0]) : null;
  }

  fields.push("updated_at = NOW()");

  const result = await getPool().query<ResearchSession>(
    `UPDATE research_sessions
     SET ${fields.join(", ")}
     WHERE id = $1
     RETURNING ${SESSION_COLUMNS}`,
    values,
  );

  return result.rows[0] ? normalizeSession(result.rows[0]) : null;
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
 *
 * Why: Membership changes must not interleave with a removal deciding whether
 * the session would be left empty, nor with deletePersona() soft-deleting a
 * persona being added.
 * How: Locks the session row FOR UPDATE, then locks active persona rows in
 * ascending ID order FOR SHARE before inserting links idempotently.
 */
export async function addSessionPersonas(
  sessionId: number,
  personaIds: number[],
): Promise<SessionWithDetails | null> {
  const uniquePersonaIds = Array.from(new Set(personaIds)).sort(
    (a, b) => a - b,
  );
  if (uniquePersonaIds.length === 0) {
    return getSessionById(sessionId);
  }

  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const locked = await client.query<{ id: number }>(
      `SELECT id FROM research_sessions WHERE id = $1 FOR UPDATE`,
      [sessionId],
    );
    if (!locked.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const activePersonas = await client.query<{ id: number }>(
      `SELECT id
       FROM personas
       WHERE id = ANY($1::bigint[]) AND is_active = TRUE
       ORDER BY id ASC
       FOR SHARE`,
      [uniquePersonaIds],
    );
    if (activePersonas.rows.length !== uniquePersonaIds.length) {
      throw new ApiError(
        400,
        "One or more selected personas could not be found",
      );
    }

    for (const personaId of uniquePersonaIds) {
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
 *
 * Why: Two overlapping removals can each observe the other persona still
 * present and together delete every participant.
 * How: Locks the session and its membership rows, then rejects the write when
 * the locked set would become empty.
 */
export async function removeSessionPersonas(
  sessionId: number,
  personaIds: number[],
): Promise<SessionWithDetails | null> {
  const uniquePersonaIds = Array.from(new Set(personaIds));
  if (uniquePersonaIds.length === 0) {
    return getSessionById(sessionId);
  }

  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const locked = await client.query<{ id: number }>(
      `SELECT id FROM research_sessions WHERE id = $1 FOR UPDATE`,
      [sessionId],
    );
    if (!locked.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const membership = await client.query<{ persona_id: number }>(
      `SELECT persona_id
       FROM session_personas
       WHERE session_id = $1
       FOR UPDATE`,
      [sessionId],
    );
    const currentIds = membership.rows.map((row) => Number(row.persona_id));
    const removeIds = new Set(uniquePersonaIds);
    const remainingCount = currentIds.filter((id) => !removeIds.has(id)).length;

    if (currentIds.length > 0 && remainingCount === 0) {
      throw new ApiError(400, "A session must include at least one persona");
    }

    await client.query(
      `DELETE FROM session_personas
       WHERE session_id = $1
         AND persona_id = ANY($2::bigint[])`,
      [sessionId, uniquePersonaIds],
    );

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
