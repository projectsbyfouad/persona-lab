/**
 * Build a two-page PDF for a completed group synthesis report.
 *
 * Why: Researchers share synthesis outcomes outside the app; PDF preserves branding.
 * How: PDFKit with committed Lato TTFs; page 1 = synthesis, page 2 = persona quotes.
 */

import { join } from "node:path";

import PDFDocument from "pdfkit";

import { formatDateTime } from "@/lib/date-format";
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
 * Draw paragraphs until `maxY`, returning the final Y and whether content was truncated.
 */
function drawLinesWithinHeight(
  doc: PDFKit.PDFDocument,
  lines: string[],
  x: number,
  y: number,
  maxY: number,
  options: DrawTextOptions,
): { y: number; truncated: boolean } {
  const lineGap = options.lineGap ?? 4;
  let currentY = y;
  let truncated = false;

  doc.font(options.font).fontSize(options.fontSize).fillColor(options.color ?? COLORS.text);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isSpacer = line === "";
    const blockHeight = isSpacer
      ? options.fontSize * 0.55
      : doc.heightOfString(line, { width: CONTENT_WIDTH, lineGap });

    if (currentY + blockHeight > maxY) {
      const ellipsis = "…";
      const remaining = maxY - currentY - options.fontSize;
      if (remaining > options.fontSize * 1.5) {
        doc.text(ellipsis, x, currentY, { width: CONTENT_WIDTH, lineGap });
      }
      truncated = true;
      break;
    }

    if (isSpacer) {
      currentY += blockHeight;
      continue;
    }

    doc.text(line, x, currentY, { width: CONTENT_WIDTH, lineGap });
    currentY += blockHeight;
  }

  return { y: currentY, truncated };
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
 * Generate a two-page PDF buffer for a completed synthesis report.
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

  // --- Page 1 ---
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
  const pageOneMaxY = PAGE.height - PAGE.margin;
  const synthesisResult = drawLinesWithinHeight(doc, synthesisLines, PAGE.margin, y, pageOneMaxY, {
    font: fonts.regular,
    fontSize: 10.5,
    color: COLORS.muted,
    lineGap: 5,
  });

  if (synthesisResult.truncated) {
    doc
      .font(fonts.regular)
      .fontSize(8)
      .fillColor(COLORS.faint)
      .text(
        "Synthesis text continues in the exported Markdown file if you need the full document.",
        PAGE.margin,
        pageOneMaxY - 10,
        { width: CONTENT_WIDTH, align: "right" },
      );
  }

  doc
    .font(fonts.regular)
    .fontSize(8)
    .fillColor(COLORS.faint)
    .text("Page 1 of 2", PAGE.margin, PAGE.height - PAGE.margin + 8, {
      width: CONTENT_WIDTH,
      align: "right",
    });

  // --- Page 2 ---
  doc.addPage();
  y = drawPageHeader(doc, fonts, "Individual persona responses", report.question);
  y = drawSectionLabel(doc, fonts, "Responses", PAGE.margin, y);

  const responses = [...report.responses].sort((a, b) => a.persona_id - b.persona_id);
  const footerReserve = 28;
  const pageTwoMaxY = PAGE.height - PAGE.margin - footerReserve;
  const available = Math.max(120, pageTwoMaxY - y);
  const slotHeight =
    responses.length > 0 ? Math.min(available / responses.length, 160) : available;

  for (const response of responses) {
    const name =
      personaNames.get(response.persona_id) ?? `Persona #${response.persona_id}`;
    const cardPadding = 10;
    const nameBand = 18;
    const cardTop = y;
    const cardInnerTop = cardTop + cardPadding + nameBand;
    const cardBottom = Math.min(cardTop + slotHeight, pageTwoMaxY);
    const cardHeight = cardBottom - cardTop;

    if (cardHeight < 40) {
      break;
    }

    doc.roundedRect(PAGE.margin, cardTop, CONTENT_WIDTH, cardHeight, 8).fill("#fafaf9");
    doc
      .roundedRect(PAGE.margin, cardTop, CONTENT_WIDTH, cardHeight, 8)
      .lineWidth(0.75)
      .strokeColor(COLORS.border)
      .stroke();

    doc
      .font(fonts.bold)
      .fontSize(10)
      .fillColor(COLORS.accent)
      .text(name, PAGE.margin + cardPadding, cardTop + cardPadding, {
        width: CONTENT_WIDTH - cardPadding * 2,
      });

    const plainLines = markdownToPlainLines(response.content.trim());
    drawLinesWithinHeight(
      doc,
      plainLines,
      PAGE.margin + cardPadding,
      cardInnerTop,
      cardBottom - cardPadding,
      {
        font: fonts.regular,
        fontSize: 9.5,
        color: COLORS.muted,
        lineGap: 3,
      },
    );

    y = cardTop + cardHeight + 10;
    if (y > pageTwoMaxY - 30) {
      break;
    }
  }

  if (responses.length === 0) {
    doc
      .font(fonts.regular)
      .fontSize(10)
      .fillColor(COLORS.muted)
      .text("No individual responses recorded.", PAGE.margin, y);
  }

  doc
    .font(fonts.regular)
    .fontSize(8)
    .fillColor(COLORS.faint)
    .text("Page 2 of 2", PAGE.margin, PAGE.height - PAGE.margin + 8, {
      width: CONTENT_WIDTH,
      align: "right",
    });

  return collectPdfBuffer(doc);
}