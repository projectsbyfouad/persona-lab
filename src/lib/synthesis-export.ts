import type { SynthesisReportWithResponses } from "@/lib/types";

/**
 * Format a completed synthesis report and its individual persona responses as Markdown.
 */
export function formatSynthesisReportAsMarkdown(
  report: SynthesisReportWithResponses,
  personaNames: ReadonlyMap<number, string>,
): string {
  const createdDate = new Date(report.created_at).toISOString();

  const lines: string[] = [
    `# Group Synthesis Report #${report.id}`,
    "",
    `- **Created:** ${createdDate}`,
    `- **Status:** ${report.status}`,
    "",
    "## Research Question",
    "",
    report.question,
    "",
    "## Synthesis Report",
    "",
    report.report?.trim() || "_No synthesis report available._",
    "",
    "## Individual Persona Responses",
    "",
  ];

  if (report.responses.length === 0) {
    lines.push("_No individual responses recorded._");
  } else {
    for (const response of report.responses) {
      const name =
        personaNames.get(response.persona_id) ??
        `Persona #${response.persona_id}`;
      lines.push(`### ${name}`);
      lines.push("");
      lines.push(response.content.trim());
      lines.push("");
    }
  }

  return lines.join("\n").trimEnd() + "\n";
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Format a completed synthesis report and its individual persona responses as CSV.
 *
 * Includes a summary row (`row_type = "synthesis"`) followed by one row per persona response.
 */
export function formatSynthesisReportAsCsv(
  report: SynthesisReportWithResponses,
  personaNames: ReadonlyMap<number, string>,
): string {
  const headers = [
    "report_id",
    "created_at",
    "row_type",
    "persona_id",
    "persona_name",
    "question",
    "content",
  ];

  const rows: string[][] = [
    headers,
    [
      escapeCsvCell(report.id),
      escapeCsvCell(report.created_at),
      escapeCsvCell("synthesis"),
      "",
      escapeCsvCell("All Personas (Synthesis)"),
      escapeCsvCell(report.question),
      escapeCsvCell(report.report ?? ""),
    ],
  ];

  for (const response of report.responses) {
    const personaName =
      personaNames.get(response.persona_id) ??
      `Persona #${response.persona_id}`;
    rows.push([
      escapeCsvCell(report.id),
      escapeCsvCell(response.created_at),
      escapeCsvCell("persona_response"),
      escapeCsvCell(response.persona_id),
      escapeCsvCell(personaName),
      escapeCsvCell(report.question),
      escapeCsvCell(response.content),
    ]);
  }

  return rows.map((row) => row.join(",")).join("\r\n") + "\r\n";
}

/**
 * Trigger a browser download for a string payload.
 */
export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
