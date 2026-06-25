import { after, NextResponse } from "next/server";

import { processGroupSynthesis, startGroupSynthesis } from "@/lib/research";
import {
  listSynthesisReports,
  synthesisReportNeedsProcessing,
} from "@/lib/synthesis";

function schedulePendingSynthesisReports(
  reports: Awaited<ReturnType<typeof listSynthesisReports>>,
) {
  for (const report of reports) {
    if (!synthesisReportNeedsProcessing(report)) {
      continue;
    }

    after(async () => {
      try {
        await processGroupSynthesis(report.id);
      } catch (error) {
        console.error(
          `Background group synthesis failed for report ${report.id}:`,
          error,
        );
      }
    });
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const sessionId = Number(id);

    if (Number.isNaN(sessionId)) {
      return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
    }

    const reports = await listSynthesisReports(sessionId);
    schedulePendingSynthesisReports(reports);
    return NextResponse.json({ reports });
  } catch (error) {
    console.error("Failed to list synthesis reports:", error);

    const message =
      error instanceof Error ? error.message : "Failed to list synthesis reports";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const sessionId = Number(id);

    if (Number.isNaN(sessionId)) {
      return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
    }

    const body = await request.json();
    const question = typeof body.question === "string" ? body.question : "";

    const result = await startGroupSynthesis(sessionId, question);

    // Continue OpenAI work after the response so the client can navigate away.
    after(async () => {
      try {
        await processGroupSynthesis(result.report.id);
      } catch (error) {
        console.error(
          `Background group synthesis failed for report ${result.report.id}:`,
          error,
        );
      }
    });

    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    console.error("Failed to start group synthesis:", error);

    const message =
      error instanceof Error ? error.message : "Failed to start group synthesis";

    const status = message.includes("not found")
      ? 404
      : message.includes("required") || message.includes("No personas")
        ? 400
        : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
