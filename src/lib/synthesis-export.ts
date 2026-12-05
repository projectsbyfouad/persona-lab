import type { SynthesisReportWithResponses, SynthesisResponse } from "@/lib/types";
import { formatDateTime } from "@/lib/date-format";

/** Resolve a persona label for synthesis exports and UI (never numeric IDs). */
export function getSynthesisPersonaDisplayName(
  response: Pick<SynthesisResponse, "persona_id" | "persona_name">,
  personaNames?: ReadonlyMap<number, string>,
): string {
  const joinedName = response.persona_name?.trim();
  if (joinedName) {
    return joinedName;
  }
  const mappedName = personaNames?.get(Number(response.persona_id))?.trim();
  if (mappedName) {
    return mappedName;
  }
  return "Unknown persona";
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/_(.+?)_/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[(.+?)\]\([^)]+\)/g, "$1")
    .trim();
}

/**
 * First markdown H1 in the synthesis body, used as the document title for
 * markdown export and the PDF filename. Falls back to a numbered label when
 * the model omitted a title heading.
 */
export function getSynthesisReportTitle(
  report: Pick<SynthesisReportWithResponses, "id" | "report">,
): string {
  const markdown = report.report?.trim() ?? "";
  const heading = markdown.match(/^\s*#(?!#)\s+(.+)$/m);
  const title = heading?.[1] ? stripInlineMarkdown(heading[1]) : "";
  return title || `Group Synthesis Report #${report.id}`;
}

/** Drop a leading H1 so the document title is not repeated in the report body. */
export function stripLeadingMarkdownH1(markdown: string): string {
  return markdown.replace(/^\s*#(?!#)\s+.+\n*/, "").trimStart();
}

/**
 * Sanitize a report title for use as a download filename (macOS/Windows-safe).
 */
export function synthesisExportFilename(title: string, extension: string): string {
  const withoutColons = title.replace(/:/g, " -");
  const withoutIllegal = withoutColons.replace(/[\u0000-\u001f<>:"/\\|?*]/g, "");
  const collapsed = withoutIllegal.replace(/\s+/g, " ").trim();
  const base = collapsed.slice(0, 120) || "Group Synthesis Report";
  const ext = extension.replace(/^\./, "");
  return `${base}.${ext}`;
}

/** RFC 5987 Content-Disposition so Unicode titles survive the download. */
export function contentDispositionAttachment(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "'");
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/**
 * Format a completed synthesis report and its individual persona responses as Markdown.
 */
export function formatSynthesisReportAsMarkdown(
  report: SynthesisReportWithResponses,
  personaNames: ReadonlyMap<number, string>,
): string {
  const createdDate = formatDateTime(report.created_at);
  const title = getSynthesisReportTitle(report);
  const body = report.report?.trim()
    ? stripLeadingMarkdownH1(report.report.trim()) || "_No synthesis report available._"
    : "_No synthesis report available._";

  const lines: string[] = [
    `# ${title}`,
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
    body,
    "",
    "## Individual Persona Responses",
    "",
  ];

  if (report.responses.length === 0) {
    lines.push("_No individual responses recorded._");
  } else {
    for (const response of report.responses) {
      const name = getSynthesisPersonaDisplayName(response, personaNames);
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
    "model",
    "temperature",
    "input_tokens",
    "output_tokens",
    "question",
    "content",
  ];

  const rows: string[][] = [
    headers,
    [
      escapeCsvCell(report.id),
      escapeCsvCell(formatDateTime(report.created_at)),
      escapeCsvCell("synthesis"),
      "",
      escapeCsvCell("All Personas (Synthesis)"),
      "",
      "",
      "",
      "",
      escapeCsvCell(report.question),
      escapeCsvCell(report.report ?? ""),
    ],
  ];

  for (const response of report.responses) {
    const personaName = getSynthesisPersonaDisplayName(response, personaNames);
    rows.push([
      escapeCsvCell(report.id),
      escapeCsvCell(formatDateTime(response.created_at)),
      escapeCsvCell("persona_response"),
      escapeCsvCell(response.persona_id),
      escapeCsvCell(personaName),
      escapeCsvCell(response.model),
      escapeCsvCell(response.temperature),
      escapeCsvCell(response.input_tokens),
      escapeCsvCell(response.output_tokens),
      escapeCsvCell(report.question),
      escapeCsvCell(response.content),
    ]);
  }

  return rows.map((row) => row.join(",")).join("\r\n") + "\r\n";
}

/**
 * Trigger a browser download for a string payload.
 */
/**
 * Trigger a browser download for binary content (e.g. PDF from an API route).
 */
export function downloadBlob(filename: string, blob: Blob): boolean {
  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") {
    return false;
  }
  let url: string | null = null;
  let anchor: HTMLAnchorElement | null = null;
  try {
    url = URL.createObjectURL(blob);
    anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    return true;
  } catch (error) {
    console.error("Failed to download blob export:", error);
    return false;
  } finally {
    try {
      anchor?.remove();
      if (url) URL.revokeObjectURL(url);
    } catch (cleanupError) {
      console.warn("Failed to clean up blob download:", cleanupError);
    }
  }
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): boolean {
  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") {
    return false;
  }
  let url: string | null = null;
  let anchor: HTMLAnchorElement | null = null;
  try {
    const blob = new Blob([content], { type: mimeType });
    url = URL.createObjectURL(blob);
    anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    return true;
  } catch (error) {
    console.error("Failed to download synthesis export:", error);
    return false;
  } finally {
    try {
      anchor?.remove();
      if (url) URL.revokeObjectURL(url);
    } catch (cleanupError) {
      console.warn("Failed to clean up synthesis export download:", cleanupError);
    }
  }
}
