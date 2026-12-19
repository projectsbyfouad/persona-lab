import "server-only";

import { ApiError } from "@/lib/api-validation";
import { getPool } from "@/lib/db";
import type {
  SynthesisReport,
  SynthesisReportWithResponses,
  SynthesisResponse,
} from "@/lib/types";

import {
  STALE_PROCESSING_MS,
  synthesisReportNeedsProcessing,
} from "@/lib/synthesis-merge";

export { STALE_PROCESSING_MS, synthesisReportNeedsProcessing };

/**
 * Raised when this worker no longer owns the report.
 *
 * Why: A stale-processing reclaim can start a second worker. The loser must
 * stop without marking a completed report as failed.
 */
export class SynthesisClaimLostError extends Error {
  constructor() {
    super("Synthesis report is no longer processing");
    this.name = "SynthesisClaimLostError";
  }
}

/**
 * Atomically claim a pending (or stale) report and return a monotonic fencing token.
 *
 * Why: Without a fencing token, a stalled worker whose report was reclaimed after
 * STALE_PROCESSING_MS still sees status = 'processing' and can overwrite the new
 * worker's responses or mark the active run as failed.
 * How: Increments claim_version on every claim and returns it so subsequent writes
 * only succeed while this worker's claim_version matches the row.
 */
export async function claimSynthesisReport(
  reportId: number,
): Promise<number | null> {
  const result = await getPool().query<{ claim_version: string | number }>(
    `UPDATE synthesis_reports
     SET status = 'processing',
         error_message = NULL,
         claim_version = claim_version + 1
     WHERE id = $1
       AND (
         status = 'pending'
         OR (
           status = 'processing'
           AND updated_at < NOW() - ($2 * INTERVAL '1 millisecond')
         )
       )
     RETURNING claim_version`,
    [reportId, STALE_PROCESSING_MS],
  );
  const row = result.rows[0];
  return row ? Number(row.claim_version) : null;
}

const SYNTHESIS_REPORT_COLUMNS = `id, session_id, question, report, status, error_message, created_at, updated_at`;
const SYNTHESIS_RESPONSE_COLUMNS = `id, synthesis_report_id, persona_id, content, model, temperature, input_tokens, output_tokens, created_at`;
const SYNTHESIS_RESPONSE_SELECT = `sr.id, sr.synthesis_report_id, sr.persona_id, p.name AS persona_name, sr.content, sr.model, sr.temperature, sr.input_tokens, sr.output_tokens, sr.created_at`;

/** pg returns BIGINT ids as strings; normalize so route comparisons stay strict. */
function normalizeSynthesisReport(row: SynthesisReport): SynthesisReport {
  return {
    ...row,
    id: Number(row.id),
    session_id: Number(row.session_id),
  };
}

function normalizeSynthesisResponse(
  row: SynthesisResponse & { persona_name?: string | null },
): SynthesisResponse {
  return {
    ...row,
    id: Number(row.id),
    synthesis_report_id: Number(row.synthesis_report_id),
    persona_id: Number(row.persona_id),
    persona_name: row.persona_name?.trim() || null,
    temperature: row.temperature != null ? Number(row.temperature) : null,
    input_tokens: row.input_tokens != null ? Number(row.input_tokens) : null,
    output_tokens: row.output_tokens != null ? Number(row.output_tokens) : null,
  };
}

export interface SynthesisResponseInput {
  personaId: number;
  content: string;
  model?: string | null;
  temperature?: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
}

/**
 * List synthesis reports for a session, newest first, with per-persona responses.
 */
export async function listSynthesisReports(
  sessionId: number,
): Promise<SynthesisReportWithResponses[]> {
  const reportsResult = await getPool().query<SynthesisReport>(
    `SELECT ${SYNTHESIS_REPORT_COLUMNS}
     FROM synthesis_reports
     WHERE session_id = $1
     ORDER BY created_at DESC, id DESC`,
    [sessionId],
  );

  if (reportsResult.rows.length === 0) {
    return [];
  }

  const reports = reportsResult.rows.map(normalizeSynthesisReport);
  const reportIds = reports.map((report) => report.id);
  const responsesResult = await getPool().query<SynthesisResponse>(
    `SELECT ${SYNTHESIS_RESPONSE_SELECT}
     FROM synthesis_responses sr
     LEFT JOIN personas p ON p.id = sr.persona_id
     WHERE sr.synthesis_report_id = ANY($1::bigint[])
     ORDER BY sr.persona_id ASC`,
    [reportIds],
  );

  const responsesByReport = new Map<number, SynthesisResponse[]>();
  for (const response of responsesResult.rows.map(normalizeSynthesisResponse)) {
    const existing = responsesByReport.get(response.synthesis_report_id) ?? [];
    existing.push(response);
    responsesByReport.set(response.synthesis_report_id, existing);
  }

  return reports.map((report) => ({
    ...report,
    responses: responsesByReport.get(report.id) ?? [],
  }));
}

/**
 * Load a single synthesis report with its per-persona responses.
 */
export async function getSynthesisReportById(
  reportId: number,
): Promise<SynthesisReportWithResponses | null> {
  const reportResult = await getPool().query<SynthesisReport>(
    `SELECT ${SYNTHESIS_REPORT_COLUMNS}
     FROM synthesis_reports
     WHERE id = $1`,
    [reportId],
  );

  const report = reportResult.rows[0];
  if (!report) {
    return null;
  }

  const responsesResult = await getPool().query<SynthesisResponse>(
    `SELECT ${SYNTHESIS_RESPONSE_SELECT}
     FROM synthesis_responses sr
     LEFT JOIN personas p ON p.id = sr.persona_id
     WHERE sr.synthesis_report_id = $1
     ORDER BY sr.persona_id ASC`,
    [reportId],
  );

  return {
    ...normalizeSynthesisReport(report),
    responses: responsesResult.rows.map(normalizeSynthesisResponse),
  };
}

/**
 * Atomically verify the session has personas and enqueue a pending synthesis report.
 *
 * Why: Checking session existence/personas in one query and inserting the report
 * in another races with concurrent session deletion or persona removal.
 * How: Locks the session row FOR NO KEY UPDATE (matching the subsequent updated_at
 * bump without lock-upgrade deadlocks), verifies at least one persona is linked,
 * inserts the pending report, and bumps updated_at in a single transaction.
 */
export async function createPendingSynthesisReportForSession(input: {
  sessionId: number;
  question: string;
}): Promise<SynthesisReportWithResponses> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    const sessionResult = await client.query<{ id: number }>(
      `SELECT id FROM research_sessions WHERE id = $1 FOR NO KEY UPDATE`,
      [input.sessionId],
    );
    if (!sessionResult.rows[0]) {
      throw new ApiError(404, "Session not found");
    }

    const personaCountResult = await client.query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM session_personas
       WHERE session_id = $1`,
      [input.sessionId],
    );
    if ((personaCountResult.rows[0]?.count ?? 0) === 0) {
      throw new ApiError(400, "No personas in this session");
    }

    const reportResult = await client.query<SynthesisReport>(
      `INSERT INTO synthesis_reports (session_id, question, status)
       VALUES ($1, $2, 'pending')
       RETURNING ${SYNTHESIS_REPORT_COLUMNS}`,
      [input.sessionId, input.question],
    );

    await client.query(
      `UPDATE research_sessions SET updated_at = NOW() WHERE id = $1`,
      [input.sessionId],
    );

    await client.query("COMMIT");

    return {
      ...normalizeSynthesisReport(reportResult.rows[0]),
      responses: [],
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Create a pending synthesis report so background processing can return immediately.
 *
 * Why: Group synthesis may outlive the browser tab; the row is the durable job record.
 * How: Inserts question + pending status; report body is filled when processing completes.
 */
export async function createPendingSynthesisReport(input: {
  sessionId: number;
  question: string;
}): Promise<SynthesisReportWithResponses> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const reportResult = await client.query<SynthesisReport>(
      `INSERT INTO synthesis_reports (session_id, question, status)
       VALUES ($1, $2, 'pending')
       RETURNING ${SYNTHESIS_REPORT_COLUMNS}`,
      [input.sessionId, input.question],
    );

    await client.query(
      `UPDATE research_sessions SET updated_at = NOW() WHERE id = $1`,
      [input.sessionId],
    );
    await client.query("COMMIT");

    return {
      ...normalizeSynthesisReport(reportResult.rows[0]),
      responses: [],
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Persist a completed group synthesis run and its per-persona responses.
 *
 * Why: Enforces the worker's fencing token (`claimVersion`) so a displaced stale
 * worker cannot overwrite a reclaiming worker's output, and prunes stale
 * responses left over from an earlier crashed attempt if session membership changed.
 */
export async function completeSynthesisReport(input: {
  reportId: number;
  report: string;
  responses: SynthesisResponseInput[];
  claimVersion?: number;
}): Promise<SynthesisReportWithResponses> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    const reportResult =
      input.claimVersion !== undefined
        ? await client.query<SynthesisReport>(
            `UPDATE synthesis_reports
             SET report = $2,
                 status = 'completed',
                 error_message = NULL
             WHERE id = $1
               AND status = 'processing'
               AND claim_version = $3
             RETURNING ${SYNTHESIS_REPORT_COLUMNS}`,
            [input.reportId, input.report, input.claimVersion],
          )
        : await client.query<SynthesisReport>(
            `UPDATE synthesis_reports
             SET report = $2,
                 status = 'completed',
                 error_message = NULL
             WHERE id = $1
               AND status IN ('pending', 'processing')
             RETURNING ${SYNTHESIS_REPORT_COLUMNS}`,
            [input.reportId, input.report],
          );

    const report = reportResult.rows[0];
    if (!report) {
      throw new SynthesisClaimLostError();
    }

    const completedPersonaIds = input.responses.map(
      (response) => response.personaId,
    );
    if (completedPersonaIds.length > 0) {
      await client.query(
        `DELETE FROM synthesis_responses
         WHERE synthesis_report_id = $1
           AND NOT (persona_id = ANY($2::bigint[]))`,
        [report.id, completedPersonaIds],
      );
    } else {
      await client.query(
        `DELETE FROM synthesis_responses
         WHERE synthesis_report_id = $1`,
        [report.id],
      );
    }

    const responses: SynthesisResponse[] = [];

    for (const response of input.responses) {
      const responseResult = await client.query<SynthesisResponse>(
        `INSERT INTO synthesis_responses (
           synthesis_report_id, persona_id, content, model, temperature, input_tokens, output_tokens
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (synthesis_report_id, persona_id) DO UPDATE SET
           content = EXCLUDED.content,
           model = EXCLUDED.model,
           temperature = EXCLUDED.temperature,
           input_tokens = EXCLUDED.input_tokens,
           output_tokens = EXCLUDED.output_tokens
         RETURNING ${SYNTHESIS_RESPONSE_COLUMNS}`,
        [
          report.id,
          response.personaId,
          response.content,
          response.model ?? null,
          response.temperature ?? null,
          response.inputTokens ?? null,
          response.outputTokens ?? null,
        ],
      );
      responses.push(normalizeSynthesisResponse(responseResult.rows[0]));
    }

    await client.query(
      `UPDATE research_sessions SET updated_at = NOW() WHERE id = $1`,
      [report.session_id],
    );

    await client.query("COMMIT");

    return {
      ...normalizeSynthesisReport(report),
      responses,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Persist an individual reply as soon as it completes so the UI can report progress.
 *
 * Why: The final report write and a reclaimed worker can overlap. Saving after
 * the report left `processing` or was reclaimed by another worker would overwrite
 * the winner's persona responses.
 * How: Locks the report row matching `claimVersion` and inserts only while this
 * worker still owns it. Also refreshes updated_at so a live run is not treated as stale.
 */
export async function saveSynthesisResponse(
  reportId: number,
  response: SynthesisResponseInput,
  claimVersion?: number,
): Promise<SynthesisResponse> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const locked = await client.query<{ id: number }>(
      `SELECT id
       FROM synthesis_reports
       WHERE id = $1
         AND status = 'processing'
         AND ($2::bigint IS NULL OR claim_version = $2)
       FOR UPDATE`,
      [reportId, claimVersion ?? null],
    );
    if (!locked.rows[0]) {
      throw new SynthesisClaimLostError();
    }

    const result = await client.query<SynthesisResponse>(
      `INSERT INTO synthesis_responses (
         synthesis_report_id, persona_id, content, model, temperature, input_tokens, output_tokens
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (synthesis_report_id, persona_id) DO UPDATE SET
         content = EXCLUDED.content,
         model = EXCLUDED.model,
         temperature = EXCLUDED.temperature,
         input_tokens = EXCLUDED.input_tokens,
         output_tokens = EXCLUDED.output_tokens
       RETURNING ${SYNTHESIS_RESPONSE_COLUMNS}`,
      [
        reportId,
        response.personaId,
        response.content,
        response.model ?? null,
        response.temperature ?? null,
        response.inputTokens ?? null,
        response.outputTokens ?? null,
      ],
    );
    await client.query(
      `UPDATE synthesis_reports
       SET updated_at = NOW()
       WHERE id = $1`,
      [reportId],
    );
    await client.query("COMMIT");
    return normalizeSynthesisResponse(result.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Mark a synthesis report as failed with a user-visible error message.
 *
 * Why: A slow worker can error after another worker reclaimed or completed the run.
 * How: Updates only when status is still processing and claim_version still matches.
 */
export async function failSynthesisReport(
  reportId: number,
  errorMessage: string,
  claimVersion?: number,
): Promise<boolean> {
  const result = await getPool().query(
    `UPDATE synthesis_reports
     SET status = 'failed',
         error_message = $2
     WHERE id = $1
       AND status = 'processing'
       AND ($3::bigint IS NULL OR claim_version = $3)`,
    [reportId, errorMessage, claimVersion ?? null],
  );
  return result.rowCount !== null && result.rowCount > 0;
}

/**
 * Persist a completed group synthesis run and its per-persona responses.
 *
 * @deprecated Prefer createPendingSynthesisReport + completeSynthesisReport for background runs.
 */
export async function createSynthesisReport(input: {
  sessionId: number;
  question: string;
  report: string;
  responses: SynthesisResponseInput[];
}): Promise<SynthesisReportWithResponses> {
  const pendingReport = await createPendingSynthesisReport({
    sessionId: input.sessionId,
    question: input.question,
  });

  return completeSynthesisReport({
    reportId: pendingReport.id,
    report: input.report,
    responses: input.responses,
  });
}
