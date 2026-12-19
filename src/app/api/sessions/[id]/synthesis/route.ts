import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";

import {
  ApiError,
  parsePositiveIntId,
  readJsonObject,
} from "@/lib/api-validation";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { checkLlmRateLimit } from "@/lib/rate-limit";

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
    const sessionId = parsePositiveIntId(id);

    if (sessionId === null) {
      return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
    }

    const reports = await listSynthesisReports(sessionId);
    schedulePendingSynthesisReports(reports);
    return NextResponse.json({ reports });
  } catch (error) {
    console.error("Failed to list synthesis reports:", error);
    return NextResponse.json(
      { error: "Failed to list synthesis reports" },
      { status: 500 },
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const sessionId = parsePositiveIntId(id);

    if (sessionId === null) {
      return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
    }

    const parsed = await readJsonObject(request);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const { body } = parsed;

    const question =
      typeof body.question === "string" ? body.question.trim() : "";
    if (!question) {
      return NextResponse.json(
        { error: "Question is required" },
        { status: 400 },
      );
    }

    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    const claims = token ? await verifySessionToken(token) : null;
    const rateLimit = checkLlmRateLimit(claims?.sid ?? "local-dev");
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: rateLimit.message },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        },
      );
    }

    const result = await startGroupSynthesis(sessionId, question);

    // Continue AI work after the response so the client can navigate away.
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
    if (error instanceof ApiError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    console.error("Failed to start group synthesis:", error);

    const message =
      error instanceof Error ? error.message : "Failed to start group synthesis";

    if (message.includes("not found")) {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    if (message.includes("required") || message.includes("No personas")) {
      return NextResponse.json({ error: message }, { status: 400 });
    }

    return NextResponse.json(
      { error: "Failed to start group synthesis" },
      { status: 500 },
    );
  }
}
