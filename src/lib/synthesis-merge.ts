import type { SynthesisReport, SynthesisReportWithResponses } from "@/lib/types";

/** Re-run processing if a worker died mid-flight. */
export const STALE_PROCESSING_MS = 10 * 60 * 1000;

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
 *
 * Lives here (not synthesis.ts) so client components and unit tests can use it
 * without importing the server-only database module.
 */
export function synthesisReportNeedsProcessing(
  report: SynthesisReport,
): boolean {
  return report.status === "pending" || isStaleProcessing(report);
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