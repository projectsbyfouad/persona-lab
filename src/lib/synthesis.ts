import { getPool } from "@/lib/db";
import type {
  SynthesisReport,
  SynthesisReportWithResponses,
  SynthesisResponse,
} from "@/lib/types";

/** Re-run processing if a worker died mid-flight. */
const STALE_PROCESSING_MS = 10 * 60 * 1000;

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

function isStaleProcessing(report: SynthesisReport): boolean {
  if (report.status !== "processing") {
    return false;
  }

  return (
    Date.now() - new Date(report.updated_at).getTime() > STALE_PROCESSING_MS
  );
}

/**
 * Whether a report still needs background Gemini work.
 */
export function synthesisReportNeedsProcessing(
  report: SynthesisReport,
): boolean {
  return report.status === "pending" || isStaleProcessing(report);
}

/** Atomically claim a pending (or stale) report to avoid duplicate workers. */
export async function claimSynthesisReport(reportId: number): Promise<boolean> {
  const result = await getPool().query<{ id: number }>(
    `UPDATE synthesis_reports
     SET status = 'processing', error_message = NULL
     WHERE id = $1
       AND (
         status = 'pending'
         OR (
           status = 'processing'
           AND updated_at < NOW() - ($2 * INTERVAL '1 millisecond')
         )
       )
     RETURNING id`,
    [reportId, STALE_PROCESSING_MS],
  );
  return result.rowCount !== null && result.rowCount > 0;
}

const SYNTHESIS_REPORT_COLUMNS = `id, session_id, question, report, status, error_message, created_at, updated_at`;
const SYNTHESIS_RESPONSE_COLUMNS = `id, synthesis_report_id, persona_id, content, model, temperature, input_tokens, output_tokens, created_at`;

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

  const reportIds = reportsResult.rows.map((report) => report.id);
  const responsesResult = await getPool().query<SynthesisResponse>(
    `SELECT ${SYNTHESIS_RESPONSE_COLUMNS}
     FROM synthesis_responses
     WHERE synthesis_report_id = ANY($1::bigint[])
     ORDER BY persona_id ASC`,
    [reportIds],
  );

  const responsesByReport = new Map<number, SynthesisResponse[]>();
  for (const response of responsesResult.rows) {
    const existing = responsesByReport.get(response.synthesis_report_id) ?? [];
    existing.push(response);
    responsesByReport.set(response.synthesis_report_id, existing);
  }

  return reportsResult.rows.map((report) => ({
    ...report,
    responses: responsesByReport.get(report.id) ?? [],
  }));
}

/**
 * Merge a poll snapshot with reports the client already knows about.
 *
 * Why: A poll that started before a new run was inserted, or an older poll that
 * returns after a newer one, would otherwise wipe the in-progress report.
 * How: Drops stale snapshots at the call site via a request id. Here, keeps
 * local pending/processing rows the snapshot has not observed yet, then sorts
 * newest first to match listSynthesisReports.
 */
export function mergePolledSynthesisReports(
  current: SynthesisReportWithResponses[],
  incoming: SynthesisReportWithResponses[],
): SynthesisReportWithResponses[] {
  const incomingIds = new Set(incoming.map((report) => report.id));
  const notYetVisible = current.filter(
    (report) =>
      !incomingIds.has(report.id) &&
      (report.status === "pending" || report.status === "processing"),
  );

  return [...notYetVisible, ...incoming].sort((a, b) => {
    const createdDelta =
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    if (createdDelta !== 0) return createdDelta;
    return b.id - a.id;
  });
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
    `SELECT ${SYNTHESIS_RESPONSE_COLUMNS}
     FROM synthesis_responses
     WHERE synthesis_report_id = $1
     ORDER BY persona_id ASC`,
    [reportId],
  );

  return {
    ...report,
    responses: responsesResult.rows,
  };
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
  const reportResult = await getPool().query<SynthesisReport>(
    `INSERT INTO synthesis_reports (session_id, question, status)
     VALUES ($1, $2, 'pending')
     RETURNING ${SYNTHESIS_REPORT_COLUMNS}`,
    [input.sessionId, input.question],
  );

  await getPool().query(
    `UPDATE research_sessions SET updated_at = NOW() WHERE id = $1`,
    [input.sessionId],
  );

  return {
    ...reportResult.rows[0],
    responses: [],
  };
}

/**
 * Persist a completed group synthesis run and its per-persona responses.
 */
export async function completeSynthesisReport(input: {
  reportId: number;
  report: string;
  responses: SynthesisResponseInput[];
}): Promise<SynthesisReportWithResponses> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    const reportResult = await client.query<SynthesisReport>(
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
      responses.push(responseResult.rows[0]);
    }

    await client.query("COMMIT");

    return {
      ...report,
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
 * the report left `processing` would overwrite the winner's persona responses.
 * How: Locks the report row and inserts only while this worker still owns it.
 * The lock also refreshes updated_at so a live run is not treated as stale.
 */
export async function saveSynthesisResponse(
  reportId: number,
  response: SynthesisResponseInput,
): Promise<SynthesisResponse> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const locked = await client.query<{ id: number }>(
      `SELECT id
       FROM synthesis_reports
       WHERE id = $1 AND status = 'processing'
       FOR UPDATE`,
      [reportId],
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
    return result.rows[0];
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
 * Why: A slow worker can error after another worker already completed the run.
 * How: Updates only a row that is still processing, and reports whether it changed.
 */
export async function failSynthesisReport(
  reportId: number,
  errorMessage: string,
): Promise<boolean> {
  const result = await getPool().query(
    `UPDATE synthesis_reports
     SET status = 'failed',
         error_message = $2
     WHERE id = $1
       AND status = 'processing'`,
    [reportId, errorMessage],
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
