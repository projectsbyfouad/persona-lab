import { getPool } from "@/lib/db";
import type {
  SynthesisReport,
  SynthesisReportWithResponses,
  SynthesisResponse,
} from "@/lib/types";

/**
 * List synthesis reports for a session, newest first, with per-persona responses.
 */
export async function listSynthesisReports(
  sessionId: number,
): Promise<SynthesisReportWithResponses[]> {
  const reportsResult = await getPool().query<SynthesisReport>(
    `SELECT *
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
    `SELECT *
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
 * Persist a completed group synthesis run and its per-persona responses.
 */
export async function createSynthesisReport(input: {
  sessionId: number;
  question: string;
  report: string;
  responses: Array<{ personaId: number; content: string }>;
}): Promise<SynthesisReportWithResponses> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");

    const reportResult = await client.query<SynthesisReport>(
      `INSERT INTO synthesis_reports (session_id, question, report)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [input.sessionId, input.question, input.report],
    );

    const report = reportResult.rows[0];
    const responses: SynthesisResponse[] = [];

    for (const response of input.responses) {
      const responseResult = await client.query<SynthesisResponse>(
        `INSERT INTO synthesis_responses (synthesis_report_id, persona_id, content)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [report.id, response.personaId, response.content],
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
