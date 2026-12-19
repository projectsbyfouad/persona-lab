import { NextResponse } from "next/server";

import { parsePositiveIntId } from "@/lib/api-validation";
import { isValidIanaTimeZone } from "@/lib/date-format";
import { getPersonasByIds } from "@/lib/personas";
import { getSessionMetaById } from "@/lib/sessions";
import { getSynthesisReportById } from "@/lib/synthesis";
import {
  contentDispositionAttachment,
  getSynthesisReportTitle,
  synthesisExportFilename,
} from "@/lib/synthesis-export";
import { buildSynthesisReportPdf } from "@/lib/synthesis-pdf";

/**
 * Download a completed group synthesis report as a branded PDF.
 * Filename matches the report title (the markdown H1).
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; reportId: string }> },
) {
  try {
    const timeZoneParam = new URL(request.url).searchParams.get("tz")?.trim();
    const timeZone =
      timeZoneParam && isValidIanaTimeZone(timeZoneParam) ? timeZoneParam : undefined;

    const { id, reportId: reportIdParam } = await context.params;
    const sessionId = parsePositiveIntId(id);
    const reportId = parsePositiveIntId(reportIdParam);

    if (sessionId === null || reportId === null) {
      return NextResponse.json({ error: "Invalid session or report id" }, { status: 400 });
    }

    const report = await getSynthesisReportById(reportId);
    if (!report || Number(report.session_id) !== sessionId) {
      return NextResponse.json({ error: "Synthesis report not found" }, { status: 404 });
    }

    if (report.status !== "completed") {
      return NextResponse.json(
        { error: "PDF export is available only for completed synthesis reports" },
        { status: 400 },
      );
    }

    const session = await getSessionMetaById(sessionId);
    const personaIds = report.responses.map((response) => response.persona_id);
    const personas = await getPersonasByIds(personaIds);
    const personaNames = new Map(personas.map((persona) => [persona.id, persona.name]));

    const pdf = await buildSynthesisReportPdf({
      report,
      personaNames,
      sessionTitle: session?.title,
      timeZone,
    });

    const filename = synthesisExportFilename(getSynthesisReportTitle(report), "pdf");

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDispositionAttachment(filename),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Failed to generate synthesis PDF:", error);
    return NextResponse.json(
      { error: "Failed to generate synthesis PDF" },
      { status: 500 },
    );
  }
}