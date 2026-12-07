/**
 * Build a multi-page PDF for a completed group synthesis report.
 *
 * Why: Researchers share synthesis outcomes outside the app; PDF preserves branding
 * without drowning the report in color. A prior full-width header plus un-reset
 * fillColor after continuation labels painted continued pages orange.
 * How: Thin accent bar + running header; black body text; PDFKit with Lato TTFs.
 */

import { join } from "node:path";

import PDFDocument from "pdfkit";

import { formatDateTime } from "@/lib/date-format";
import {
  getSynthesisPersonaDisplayName,
  getSynthesisReportTitle,
  stripLeadingMarkdownH1,
} from "@/lib/synthesis-export";
import type { SynthesisReportWithResponses } from "@/lib/types";

/** Accent is for branding only; body copy stays black for readability. */
const COLORS = {
  accent: "#9a3412",
  accentBright: "#ea580c",
  accentSurface: "#fff7ed",
  text: "#000000",
  faint: "#78716c",
  border: "#e7e5e4",
} as const;

const PAGE = {
  width: 612,
  height: 792,
  margin: 54,
} as const;

const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
/** Space between the left margin and where list copy begins (marker sits in this gutter). */
const LIST_MARKER_GUTTER_MIN = 14;
const BRAND_BAR_HEIGHT = 6;
const FOOTER_Y = PAGE.height - 36;

function contentBottomY(): number {
  return FOOTER_Y - 14;
}

export interface SynthesisPdfInput {
  report: SynthesisReportWithResponses;
  personaNames: ReadonlyMap<number, string>;
  sessionTitle?: string | null;
  /** IANA timezone from the exporting browser so created_at matches in-app display. */
  timeZone?: string;
}

interface RegisteredFonts {
  regular: string;
  bold: string;
  black: string;
}

export interface MarkdownTable {
  header: string[];
  rows: string[][];
}

export interface MarkdownLine {
  kind: "heading1" | "heading" | "body" | "bullet" | "ordered" | "spacer" | "table";
  text: string;
  /** Present when kind === "table". */
  table?: MarkdownTable;
  /** Present for ordered lists, e.g. "1." */
  marker?: string;
  /** Bold lead-in before the first colon in a list item */
  label?: string;
  /** Remainder of the list item after `label:` */
  body?: string;
}

const TABLE_CELL_PADDING_X = 5;
const TABLE_CELL_PADDING_Y = 5;
const TABLE_ROW_GAP = 0;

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

function inlineMarkdownToPlain(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/_(.+?)_/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[(.+?)\]\([^)]+\)/g, "$1")
    .trim();
}

/**
 * Split "Label: explanation" list copy so the label can render bold in PDF.
 * Skips lines with no colon or with an unreasonably long prefix.
 */
export function parseListItemLabel(plain: string): { label?: string; body: string } {
  const colonIndex = plain.indexOf(":");
  if (colonIndex === -1) {
    return { body: plain };
  }

  const label = plain.slice(0, colonIndex).trim();
  const body = plain.slice(colonIndex + 1).trimStart();
  if (!label || !body || label.length > 100) {
    return { body: plain };
  }

  return { label, body };
}

function styledLineToPlain(line: MarkdownLine): string {
  if (line.kind === "spacer") {
    return "";
  }
  if (line.kind === "table" && line.table) {
    const { header, rows } = line.table;
    return [header.join(" | "), ...rows.map((row) => row.join(" | "))].join("\n");
  }
  if (line.kind === "bullet") {
    const inner = line.label ? `${line.label}: ${line.body ?? ""}` : line.text;
    return `• ${inner}`;
  }
  if (line.kind === "ordered") {
    const inner = line.label ? `${line.label}: ${line.body ?? ""}` : line.text;
    return `${line.marker ?? ""} ${inner}`.trim();
  }
  return line.text;
}

function listMarkerText(line: MarkdownLine): string {
  return line.kind === "ordered" ? (line.marker ?? "1.") : "•";
}

function listItemText(line: MarkdownLine): string {
  if (line.label && line.body !== undefined) {
    return `${line.label}: ${line.body}`;
  }
  return line.text;
}

/**
 * Hanging-indent layout: marker flush in the gutter, body text indented so wraps
 * align under the first line of copy (Word-style), not under the bullet.
 */
function listTextLayout(
  doc: PDFKit.PDFDocument,
  line: MarkdownLine,
  body: DrawTextOptions,
): { marker: string; textX: number; textWidth: number } {
  const marker = listMarkerText(line);
  doc.font(body.font).fontSize(body.fontSize);
  const gutter = Math.max(
    LIST_MARKER_GUTTER_MIN,
    doc.widthOfString(marker) + 6,
    doc.widthOfString("•") + 6,
  );
  return { marker, textX: gutter, textWidth: CONTENT_WIDTH - gutter };
}

/** Split a GFM table row into plain-text cells (pipes required for table detection). */
export function parseMarkdownTableCells(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith("|")) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.split("|").map((cell) => inlineMarkdownToPlain(cell.trim()));
}

function isMarkdownTableDelimiterLine(trimmed: string): boolean {
  if (!trimmed.includes("|")) {
    return false;
  }
  const cells = parseMarkdownTableCells(trimmed);
  return (
    cells.length > 0 &&
    cells.every((cell) => /^:?-{1,}:?$/.test(cell.replace(/\s/g, "")))
  );
}

function isMarkdownTableRow(trimmed: string): boolean {
  if (!trimmed.includes("|")) {
    return false;
  }
  return parseMarkdownTableCells(trimmed).length >= 2;
}

function normalizeTableRow(cells: string[], columnCount: number): string[] {
  const row = cells.slice(0, columnCount);
  while (row.length < columnCount) {
    row.push("");
  }
  return row;
}

/**
 * Parse markdown into styled lines so PDF headings stay black and distinct.
 */
export function markdownToStyledLines(markdown: string): MarkdownLine[] {
  const withoutFences = markdown.replace(/```[\s\S]*?```/g, "");
  const lines = withoutFences.split(/\r?\n/);
  const output: MarkdownLine[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const raw = lines[lineIndex] ?? "";
    const trimmed = raw.trim();
    if (!trimmed) {
      if (output.length > 0 && output[output.length - 1]?.kind !== "spacer") {
        output.push({ kind: "spacer", text: "" });
      }
      continue;
    }

    const nextTrimmed = (lines[lineIndex + 1] ?? "").trim();
    if (
      isMarkdownTableRow(trimmed) &&
      nextTrimmed &&
      isMarkdownTableDelimiterLine(nextTrimmed)
    ) {
      const header = parseMarkdownTableCells(trimmed);
      const columnCount = header.length;
      const rows: string[][] = [];
      lineIndex += 2;
      while (lineIndex < lines.length) {
        const rowTrimmed = (lines[lineIndex] ?? "").trim();
        if (!rowTrimmed || !isMarkdownTableRow(rowTrimmed)) {
          lineIndex -= 1;
          break;
        }
        rows.push(normalizeTableRow(parseMarkdownTableCells(rowTrimmed), columnCount));
        lineIndex += 1;
      }
      output.push({
        kind: "table",
        text: "",
        table: { header, rows },
      });
      continue;
    }

    // Markdown section dividers; omit from PDF (headings already structure the report).
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(trimmed)) {
      continue;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      output.push({
        kind: level === 1 ? "heading1" : "heading",
        text: inlineMarkdownToPlain(heading[2]),
      });
      continue;
    }

    const bullet = trimmed.match(/^[-*+]\s+(.+)$/);
    if (bullet) {
      const plain = inlineMarkdownToPlain(bullet[1]);
      const parsed = parseListItemLabel(plain);
      output.push({
        kind: "bullet",
        text: plain,
        label: parsed.label,
        body: parsed.body,
      });
      continue;
    }

    const ordered = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (ordered) {
      const plain = inlineMarkdownToPlain(ordered[2]);
      const parsed = parseListItemLabel(plain);
      output.push({
        kind: "ordered",
        marker: `${ordered[1]}.`,
        text: plain,
        label: parsed.label,
        body: parsed.body,
      });
      continue;
    }

    output.push({ kind: "body", text: inlineMarkdownToPlain(trimmed) });
  }

  return output.length > 0 ? output : [{ kind: "body", text: "" }];
}

/** Strip common markdown markers while preserving paragraph breaks. */
export function markdownToPlainLines(markdown: string): string[] {
  return markdownToStyledLines(markdown).map((line) => styledLineToPlain(line));
}

interface DrawTextOptions {
  font: string;
  fontSize: number;
  color?: string;
  lineGap?: number;
}

function applyTextStyle(doc: PDFKit.PDFDocument, options: DrawTextOptions): void {
  doc.font(options.font).fontSize(options.fontSize).fillColor(options.color ?? COLORS.text);
}

function styleForLine(
  line: MarkdownLine,
  fonts: RegisteredFonts,
  body: DrawTextOptions,
): DrawTextOptions {
  if (line.kind === "heading1") {
    return { font: fonts.black, fontSize: 14, color: COLORS.text, lineGap: 3 };
  }
  if (line.kind === "heading") {
    return { font: fonts.bold, fontSize: 12, color: COLORS.text, lineGap: 3 };
  }
  return body;
}

interface TableRowSpec {
  cells: string[];
  header: boolean;
}

function tableColumnWidths(columnCount: number): number[] {
  const widthEach = CONTENT_WIDTH / columnCount;
  return Array.from({ length: columnCount }, () => widthEach);
}

function measureTableRowHeight(
  doc: PDFKit.PDFDocument,
  row: TableRowSpec,
  columnWidths: number[],
  fonts: RegisteredFonts,
  body: DrawTextOptions,
): number {
  const font = row.header ? fonts.bold : body.font;
  const fontSize = body.fontSize;
  const lineGap = body.lineGap ?? 4;
  doc.font(font).fontSize(fontSize);
  let maxHeight = 0;
  for (let column = 0; column < row.cells.length; column++) {
    const cellWidth = columnWidths[column]! - TABLE_CELL_PADDING_X * 2;
    const cellText = row.cells[column] ?? "";
    const textHeight = doc.heightOfString(cellText, { width: cellWidth, lineGap });
    maxHeight = Math.max(maxHeight, textHeight);
  }
  return maxHeight + TABLE_CELL_PADDING_Y * 2;
}

function drawTableRow(
  doc: PDFKit.PDFDocument,
  row: TableRowSpec,
  columnWidths: number[],
  x: number,
  y: number,
  fonts: RegisteredFonts,
  body: DrawTextOptions,
): number {
  const rowHeight = measureTableRowHeight(doc, row, columnWidths, fonts, body);
  const lineGap = body.lineGap ?? 4;
  let cellX = x;
  for (let column = 0; column < row.cells.length; column++) {
    const cellWidth = columnWidths[column]!;
    const cellText = row.cells[column] ?? "";
    const font = row.header ? fonts.bold : body.font;

    doc
      .rect(cellX, y, cellWidth, rowHeight)
      .strokeColor(COLORS.border)
      .lineWidth(0.5)
      .stroke();

    if (row.header) {
      doc.save();
      doc.rect(cellX, y, cellWidth, rowHeight).fill(COLORS.accentSurface);
      doc.restore();
      doc
        .rect(cellX, y, cellWidth, rowHeight)
        .strokeColor(COLORS.border)
        .lineWidth(0.5)
        .stroke();
    }

    doc
      .font(font)
      .fontSize(body.fontSize)
      .fillColor(body.color ?? COLORS.text)
      .text(cellText, cellX + TABLE_CELL_PADDING_X, y + TABLE_CELL_PADDING_Y, {
        width: cellWidth - TABLE_CELL_PADDING_X * 2,
        lineGap,
      });

    cellX += cellWidth;
  }
  return rowHeight + TABLE_ROW_GAP;
}

/**
 * Draw a GFM table across pages; repeats the header row after each page break.
 */
function drawMarkdownTableFlowing(
  doc: PDFKit.PDFDocument,
  table: MarkdownTable,
  x: number,
  startY: number,
  fonts: RegisteredFonts,
  body: DrawTextOptions,
  onNewPage: () => number,
): number {
  const columnCount = table.header.length;
  if (columnCount === 0) {
    return startY;
  }

  const columnWidths = tableColumnWidths(columnCount);
  const dataRows = table.rows.map((cells) =>
    normalizeTableRow(cells, columnCount),
  );
  let rowQueue: TableRowSpec[] = [
    { cells: table.header, header: true },
    ...dataRows.map((cells) => ({ cells, header: false })),
  ];
  let currentY = startY;
  let atPageTop = false;
  const bottomY = contentBottomY();

  while (rowQueue.length > 0) {
    const row = rowQueue[0]!;
    const rowHeight = measureTableRowHeight(doc, row, columnWidths, fonts, body);
    const rowFitsOnPage = currentY + rowHeight <= bottomY;

    // Break to a new page before drawing a row that would overflow bottomY,
    // unless we are already at the top of a fresh page (prevents infinite loops
    // on single rows taller than a full page).
    if (!rowFitsOnPage && !atPageTop) {
      addWhitePage(doc);
      currentY = onNewPage();
      atPageTop = true;
      if (!row.header) {
        rowQueue = [{ cells: table.header, header: true }, ...rowQueue];
      }
      continue;
    }

    const drawnHeight = drawTableRow(doc, row, columnWidths, x, currentY, fonts, body);
    currentY += drawnHeight;
    atPageTop = false;
    rowQueue.shift();
  }

  return currentY + 8;
}

function drawListLine(
  doc: PDFKit.PDFDocument,
  line: MarkdownLine,
  x: number,
  y: number,
  fonts: RegisteredFonts,
  body: DrawTextOptions,
): void {
  const lineGap = body.lineGap ?? 4;
  const { marker, textX, textWidth } = listTextLayout(doc, line, body);

  doc.font(body.font).fontSize(body.fontSize).fillColor(body.color ?? COLORS.text);

  doc.text(marker, x, y, {
    width: textX - 4,
    align: "right",
    lineBreak: false,
  });

  const textStartX = x + textX;
  if (line.label && line.body !== undefined) {
    doc.font(fonts.bold).text(`${line.label}:`, textStartX, y, {
      width: textWidth,
      continued: true,
      lineGap,
    });
    doc.font(body.font).text(` ${line.body}`, { width: textWidth, lineGap });
    return;
  }

  doc.font(body.font).text(line.text, textStartX, y, { width: textWidth, lineGap });
}

/**
 * Draw styled lines across pages. Re-applies fillColor after `onNewPage` so
 * orange section labels cannot leak into body copy on continued pages.
 */
function drawStyledLinesFlowing(
  doc: PDFKit.PDFDocument,
  lines: MarkdownLine[],
  x: number,
  startY: number,
  fonts: RegisteredFonts,
  body: DrawTextOptions,
  onNewPage: () => number,
): number {
  let currentY = startY;
  const bottomY = contentBottomY();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.kind === "table" && line.table) {
      currentY = drawMarkdownTableFlowing(
        doc,
        line.table,
        x,
        currentY,
        fonts,
        body,
        onNewPage,
      );
      continue;
    }

    const options = styleForLine(line, fonts, body);
    applyTextStyle(doc, options);

    const isSpacer = line.kind === "spacer";
    const isList = line.kind === "bullet" || line.kind === "ordered";
    const headingGap = line.kind === "heading" || line.kind === "heading1" ? 8 : 0;
    const lineGap = options.lineGap ?? 4;
    const listLayout = isList ? listTextLayout(doc, line, body) : null;
    const textWidth = listLayout ? listLayout.textWidth : CONTENT_WIDTH;
    const measureText = isList ? listItemText(line) : line.text;
    const blockHeight = isSpacer
      ? body.fontSize * 0.55
      : headingGap + doc.heightOfString(measureText, { width: textWidth, lineGap });

    if (currentY + blockHeight > bottomY) {
      addWhitePage(doc);
      currentY = onNewPage();
      i -= 1;
      continue;
    }

    if (isSpacer) {
      currentY += blockHeight;
      continue;
    }

    currentY += headingGap;
    applyTextStyle(doc, options);
    if (isList) {
      drawListLine(doc, line, x, currentY, fonts, body);
    } else {
      doc.text(line.text, x, currentY, { width: CONTENT_WIDTH, lineGap });
    }
    currentY += blockHeight - headingGap;
  }

  return currentY;
}

function stampPageFooters(doc: PDFKit.PDFDocument, fonts: RegisteredFonts): void {
  const range = doc.bufferedPageRange();
  const totalPages = range.count;

  for (let index = 0; index < totalPages; index++) {
    doc.switchToPage(range.start + index);
    // Footer sits in the bottom margin; disable auto page-break so stamping
    // cannot create a blank extra page per real page.
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .font(fonts.regular)
      .fontSize(8)
      .fillColor(COLORS.faint)
      .text(`Page ${index + 1} of ${totalPages}`, PAGE.margin, FOOTER_Y, {
        width: CONTENT_WIDTH,
        align: "right",
        lineBreak: false,
      });
    doc.page.margins.bottom = savedBottom;
  }
}

function fillPageWhite(doc: PDFKit.PDFDocument): void {
  doc.save();
  doc.rect(0, 0, PAGE.width, PAGE.height).fill("#ffffff");
  doc.restore();
}

function addWhitePage(doc: PDFKit.PDFDocument): void {
  doc.addPage();
  fillPageWhite(doc);
}

function drawBrandBar(doc: PDFKit.PDFDocument): void {
  doc.save();
  doc.rect(0, 0, PAGE.width, BRAND_BAR_HEIGHT).fill(COLORS.accent);
  doc.restore();
}

/**
 * Compact first-page masthead: thin accent bar, brand eyebrow, black title.
 */
function drawCoverHeader(
  doc: PDFKit.PDFDocument,
  fonts: RegisteredFonts,
  title: string,
  metaItems: string[],
): number {
  drawBrandBar(doc);
  let y = BRAND_BAR_HEIGHT + 14;

  doc
    .font(fonts.bold)
    .fontSize(8)
    .fillColor(COLORS.accentBright)
    .text("PERSONA LAB", PAGE.margin, y, {
      width: CONTENT_WIDTH,
      characterSpacing: 1.6,
    });
  y += 16;

  doc.font(fonts.black).fontSize(18).fillColor(COLORS.text);
  const titleHeight = doc.heightOfString(title, { width: CONTENT_WIDTH, lineGap: 3 });
  doc.text(title, PAGE.margin, y, { width: CONTENT_WIDTH, lineGap: 3 });
  y += titleHeight + 8;

  doc
    .font(fonts.regular)
    .fontSize(9)
    .fillColor(COLORS.faint)
    .text(metaItems.join("   ·   "), PAGE.margin, y, { width: CONTENT_WIDTH });
  y += 16;

  doc
    .moveTo(PAGE.margin, y)
    .lineTo(PAGE.width - PAGE.margin, y)
    .strokeColor(COLORS.border)
    .lineWidth(0.6)
    .stroke();

  return y + 16;
}

/**
 * Slim continuation header so later pages keep branding without a color block.
 */
function drawRunningHeader(
  doc: PDFKit.PDFDocument,
  fonts: RegisteredFonts,
  label: string,
): number {
  drawBrandBar(doc);
  const y = BRAND_BAR_HEIGHT + 10;

  doc
    .font(fonts.bold)
    .fontSize(8)
    .fillColor(COLORS.accent)
    .text("Persona Lab", PAGE.margin, y, { width: 120 });
  doc
    .font(fonts.regular)
    .fontSize(8)
    .fillColor(COLORS.faint)
    .text(label, PAGE.margin + 120, y, {
      width: CONTENT_WIDTH - 120,
      align: "right",
      lineBreak: false,
    });

  const lineY = y + 14;
  doc
    .moveTo(PAGE.margin, lineY)
    .lineTo(PAGE.width - PAGE.margin, lineY)
    .strokeColor(COLORS.border)
    .lineWidth(0.5)
    .stroke();

  return lineY + 14;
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

function drawQuestionBox(
  doc: PDFKit.PDFDocument,
  fonts: RegisteredFonts,
  question: string,
  x: number,
  y: number,
): number {
  const padding = 12;
  doc.font(fonts.regular).fontSize(11);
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

function skipMatchingTitle(lines: MarkdownLine[], title: string): MarkdownLine[] {
  const normalized = title.trim().toLowerCase();
  let start = 0;
  const first = lines[0];
  if (
    first &&
    (first.kind === "heading1" || first.kind === "heading") &&
    first.text.trim().toLowerCase() === normalized
  ) {
    start = 1;
    if (lines[start]?.kind === "spacer") {
      start += 1;
    }
  }
  return lines.slice(start);
}

/**
 * Generate a PDF buffer for a completed synthesis report.
 */
export async function buildSynthesisReportPdf(input: SynthesisPdfInput): Promise<Buffer> {
  const { report, personaNames, sessionTitle, timeZone } = input;
  const createdLabel = formatDateTime(report.created_at, timeZone ? { timeZone } : undefined);
  const sessionLabel = sessionTitle?.trim() || `Session ${report.session_id}`;
  const personaCount = report.responses.length;
  const title = getSynthesisReportTitle(report);

  const doc = new PDFDocument({
    size: "LETTER",
    margins: { top: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: {
      Title: title,
      Author: "Persona Lab",
      Subject: report.question,
    },
  });

  const fonts = registerLatoFonts(doc);
  fillPageWhite(doc);
  const synthesisBody: DrawTextOptions = {
    font: fonts.regular,
    fontSize: 10.5,
    color: COLORS.text,
    lineGap: 5,
  };
  const personaBody: DrawTextOptions = {
    font: fonts.regular,
    fontSize: 9.5,
    color: COLORS.text,
    lineGap: 3,
  };

  let y = drawCoverHeader(doc, fonts, title, [
    createdLabel,
    sessionLabel,
    `${personaCount} persona${personaCount === 1 ? "" : "s"}`,
  ]);

  y = drawSectionLabel(doc, fonts, "Research question", PAGE.margin, y);
  y = drawQuestionBox(doc, fonts, report.question, PAGE.margin, y);

  const rawBody = report.report?.trim() || "No synthesis report available.";
  const bodyWithoutTitle = stripLeadingMarkdownH1(rawBody) || rawBody;
  const synthesisLines = skipMatchingTitle(markdownToStyledLines(bodyWithoutTitle), title);
  y = drawStyledLinesFlowing(
    doc,
    synthesisLines,
    PAGE.margin,
    y,
    fonts,
    synthesisBody,
    () => drawRunningHeader(doc, fonts, title),
  );

  const bottomY = contentBottomY();
  if (y > bottomY - 140) {
    addWhitePage(doc);
    y = drawRunningHeader(doc, fonts, title);
  } else {
    y += 24;
  }
  y = drawSectionLabel(doc, fonts, "Individual persona responses", PAGE.margin, y);

  const responses = [...report.responses].sort((a, b) => a.persona_id - b.persona_id);

  for (const response of responses) {
    const name = getSynthesisPersonaDisplayName(response, personaNames);
    const nameBand = 20;

    if (y + nameBand > bottomY) {
      addWhitePage(doc);
      y = drawRunningHeader(doc, fonts, title);
    }

    doc
      .font(fonts.bold)
      .fontSize(10)
      .fillColor(COLORS.accent)
      .text(name, PAGE.margin, y, { width: CONTENT_WIDTH });
    y += nameBand;

    const plainLines = markdownToStyledLines(response.content.trim());
    y = drawStyledLinesFlowing(
      doc,
      plainLines,
      PAGE.margin,
      y,
      fonts,
      personaBody,
      () => drawRunningHeader(doc, fonts, title),
    );
    y += 16;
  }

  if (responses.length === 0) {
    doc
      .font(fonts.regular)
      .fontSize(10)
      .fillColor(COLORS.text)
      .text("No individual responses recorded.", PAGE.margin, y);
  }

  stampPageFooters(doc, fonts);

  return collectPdfBuffer(doc);
}
