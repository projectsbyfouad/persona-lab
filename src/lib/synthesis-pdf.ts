/**
 * Build a multi-page PDF for a completed group synthesis report.
 *
 * Why: Researchers share synthesis outcomes outside the app; PDF preserves branding.
 * How: PDFKit with committed Lato TTFs; synthesis flows across ~1.5-2 pages, then persona quotes.
 */

import { join } from "node:path";

import PDFDocument from "pdfkit";

import { formatDateTime } from "@/lib/date-format";
import { getSynthesisPersonaDisplayName } from "@/lib/synthesis-export";
import type { SynthesisReportWithResponses } from "@/lib/types";

/** Persona Lab palette aligned with Tailwind orange/stone usage in ResearchSynthesis. */
const COLORS = {
  accent: "#9a3412",
  accentBright: "#ea580c",
  accentSurface: "#fff7ed",
  text: "#1c1917",
  muted: "#57534e",
  faint: "#78716c",
  border: "#e7e5e4",
  white: "#ffffff",
} as const;

const PAGE = {
  width: 612,
  height: 792,
  margin: 54,
} as const;

const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
const FOOTER_HEIGHT = 22;

function contentBottomY(): number {
  return PAGE.height - PAGE.margin - FOOTER_HEIGHT;
}

export interface SynthesisPdfInput {
  report: SynthesisReportWithResponses;
  personaNames: ReadonlyMap<number, string>;
  sessionTitle?: string | null;
}

interface RegisteredFonts {
  regular: string;
  bold: string;
  black: string;
}

function fontDir(): string {
  return join(process.cwd(), "assets", "fonts", "lato");
}

function registerLatoFonts(doc: PDFKit.PDFDocument): RegisteredFonts {
  const dir = fontDir();
  const regular = "Lato-Regular";
  const bold = "Lato-Bold";
  const black = "Lato-Black";

  doc.registerFont(regular, join(dir, "Lato-Regular.ttf"));
  doc.registerFont(bold, join(dir, "Lato-Bold.ttf"));
  doc.registerFont(black, join(dir, "Lato-Black.ttf"));

  return { regular, bold, black };
}

function collectPdfBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

/** Strip common markdown markers while preserving paragraph breaks. */
export function markdownToPlainLines(markdown: string): string[] {
  const withoutFences = markdown.replace(/```[\s\S]*?```/g, "");
  const lines = withoutFences.split(/\r?\n/);
  const output: string[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (output.length > 0 && output[output.length - 1] !== "") {
        output.push("");
      }
      continue;
    }

    const heading = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (heading) {
      output.push(heading[1].replace(/\*\*/g, "").trim());
      continue;
    }

    const bullet = trimmed.match(/^[-*+]\s+(.+)$/);
    if (bullet) {
      output.push(`• ${inlineMarkdownToPlain(bullet[1])}`);
      continue;
    }

    const ordered = trimmed.match(/^\d+\.\s+(.+)$/);
    if (ordered) {
      output.push(`${ordered[0].match(/^\d+/)?.[0]}. ${inlineMarkdownToPlain(ordered[1])}`);
      continue;
    }

    output.push(inlineMarkdownToPlain(trimmed));
  }

  return output.length > 0 ? output : [""];
}

function inlineMarkdownToPlain(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/_(.+?)_/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[(.+?)\]\([^)]+\)/g, "$1")
    .trim();
}

interface DrawTextOptions {
  font: string;
  fontSize: number;
  color?: string;
  lineGap?: number;
}

/**
 * Draw lines across pages without truncation; calls `onNewPage` to set Y after each break.
 */
function drawLinesFlowing(
  doc: PDFKit.PDFDocument,
  lines: string[],
  x: number,
  startY: number,
  options: DrawTextOptions,
  onNewPage: () => number,
): number {
  let currentY = startY;
  const bottomY = contentBottomY();

  doc.font(options.font).fontSize(options.fontSize).fillColor(options.color ?? COLORS.text);
  const lineGap = options.lineGap ?? 4;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isSpacer = line === "";
    const blockHeight = isSpacer
      ? options.fontSize * 0.55
      : doc.heightOfString(line, { width: CONTENT_WIDTH, lineGap });

    if (currentY + blockHeight > bottomY) {
      doc.addPage();
      currentY = onNewPage();
      i -= 1;
      continue;
    }

    if (isSpacer) {
      currentY += blockHeight;
      continue;
    }

    doc.text(line, x, currentY, { width: CONTENT_WIDTH, lineGap });
    currentY += blockHeight;
  }

  return currentY;
}

function stampPageFooters(doc: PDFKit.PDFDocument, fonts: RegisteredFonts): void {
  const range = doc.bufferedPageRange();
  const totalPages = range.count;
  const footerY = PAGE.height - PAGE.margin + 8;

  for (let index = 0; index < totalPages; index++) {
    doc.switchToPage(range.start + index);
    doc
      .font(fonts.regular)
      .fontSize(8)
      .fillColor(COLORS.faint)
      .text(`Page ${index + 1} of ${totalPages}`, PAGE.margin, footerY, {
        width: CONTENT_WIDTH,
        align: "right",
      });
  }
}

function drawPageHeader(
  doc: PDFKit.PDFDocument,
  fonts: RegisteredFonts,
  title: string,
  subtitle: string,
): number {
  const headerHeight = 86;
  doc.save();
  doc.rect(0, 0, PAGE.width, headerHeight).fill(COLORS.accent);
  doc.fillColor(COLORS.white).font(fonts.black).fontSize(22).text("Persona Lab", PAGE.margin, 26);
  doc.font(fonts.regular).fontSize(11).text(title, PAGE.margin, 52, { width: CONTENT_WIDTH });
  doc.font(fonts.regular).fontSize(9).fillColor("#fed7aa").text(subtitle, PAGE.margin, 68, {
    width: CONTENT_WIDTH,
  });
  doc.restore();
  return headerHeight + 20;
}

function drawSectionLabel(
  doc: PDFKit.PDFDocument,
  fonts: RegisteredFonts,
  label: string,
  x: number,
  y: number,
): number {
  doc
    .font(fonts.bold)
    .fontSize(9)
    .fillColor(COLORS.accentBright)
    .text(label.toUpperCase(), x, y, { characterSpacing: 0.6, width: CONTENT_WIDTH });
  return y + 16;
}

function drawMetaRow(
  doc: PDFKit.PDFDocument,
  fonts: RegisteredFonts,
  items: string[],
  x: number,
  y: number,
): number {
  doc.font(fonts.regular).fontSize(9).fillColor(COLORS.faint).text(items.join("   ·   "), x, y, {
    width: CONTENT_WIDTH,
  });
  return y + 18;
}

function drawQuestionBox(
  doc: PDFKit.PDFDocument,
  fonts: RegisteredFonts,
  question: string,
  x: number,
  y: number,
): number {
  const padding = 12;
  const textHeight = doc.heightOfString(question, {
    width: CONTENT_WIDTH - padding * 2,
    lineGap: 3,
  });
  const boxHeight = textHeight + padding * 2;

  doc.roundedRect(x, y, CONTENT_WIDTH, boxHeight, 8).fill(COLORS.accentSurface);
  doc
    .font(fonts.regular)
    .fontSize(11)
    .fillColor(COLORS.text)
    .text(question, x + padding, y + padding, {
      width: CONTENT_WIDTH - padding * 2,
      lineGap: 3,
    });

  return y + boxHeight + 18;
}

/**
 * Generate a PDF buffer for a completed synthesis report.
 */
export async function buildSynthesisReportPdf(input: SynthesisPdfInput): Promise<Buffer> {
  const { report, personaNames, sessionTitle } = input;
  const createdLabel = formatDateTime(report.created_at);
  const sessionLabel = sessionTitle?.trim() || `Session ${report.session_id}`;
  const personaCount = report.responses.length;

  const doc = new PDFDocument({
    size: "LETTER",
    margins: { top: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: {
      Title: `Group Synthesis Report #${report.id}`,
      Author: "Persona Lab",
      Subject: report.question,
    },
  });

  const fonts = registerLatoFonts(doc);
  const synthesisBody: DrawTextOptions = {
    font: fonts.regular,
    fontSize: 10.5,
    color: COLORS.muted,
    lineGap: 5,
  };
  const personaBody: DrawTextOptions = {
    font: fonts.regular,
    fontSize: 9.5,
    color: COLORS.muted,
    lineGap: 3,
  };

  let y = drawPageHeader(
    doc,
    fonts,
    "Group synthesis report",
    `Report #${report.id}  ·  ${createdLabel}`,
  );

  y = drawMetaRow(doc, fonts, [sessionLabel, `${personaCount} persona${personaCount === 1 ? "" : "s"}`], PAGE.margin, y);
  y = drawSectionLabel(doc, fonts, "Research question", PAGE.margin, y);
  y = drawQuestionBox(doc, fonts, report.question, PAGE.margin, y);
  y = drawSectionLabel(doc, fonts, "Synthesis report", PAGE.margin, y);

  const synthesisLines = markdownToPlainLines(report.report?.trim() || "No synthesis report available.");
  y = drawLinesFlowing(doc, synthesisLines, PAGE.margin, y, synthesisBody, () =>
    drawSectionLabel(doc, fonts, "Synthesis report (continued)", PAGE.margin, PAGE.margin),
  );

  const bottomY = contentBottomY();
  if (y > bottomY - 140) {
    doc.addPage();
    y = PAGE.margin;
  } else {
    y += 28;
  }

  y = drawPageHeader(doc, fonts, "Individual persona responses", report.question);
  y = drawSectionLabel(doc, fonts, "Responses", PAGE.margin, y);

  const responses = [...report.responses].sort((a, b) => a.persona_id - b.persona_id);

  for (const response of responses) {
    const name = getSynthesisPersonaDisplayName(response, personaNames);
    const nameBand = 20;

    if (y + nameBand > bottomY) {
      doc.addPage();
      y = drawSectionLabel(
        doc,
        fonts,
        "Responses (continued)",
        PAGE.margin,
        PAGE.margin,
      );
    }

    doc
      .font(fonts.bold)
      .fontSize(10)
      .fillColor(COLORS.accent)
      .text(name, PAGE.margin, y, { width: CONTENT_WIDTH });
    y += nameBand;

    const plainLines = markdownToPlainLines(response.content.trim());
    y = drawLinesFlowing(doc, plainLines, PAGE.margin, y, personaBody, () =>
      drawSectionLabel(doc, fonts, "Responses (continued)", PAGE.margin, PAGE.margin),
    );
    y += 16;
  }

  if (responses.length === 0) {
    doc
      .font(fonts.regular)
      .fontSize(10)
      .fillColor(COLORS.muted)
      .text("No individual responses recorded.", PAGE.margin, y);
  }

  stampPageFooters(doc, fonts);

  return collectPdfBuffer(doc);
}