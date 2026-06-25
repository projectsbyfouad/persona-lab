import { NextResponse } from "next/server";

import { runGroupSynthesis } from "@/lib/research";
import { listSynthesisReports } from "@/lib/synthesis";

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

    const result = await runGroupSynthesis(sessionId, question);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to run group synthesis:", error);

    const message =
      error instanceof Error ? error.message : "Failed to run group synthesis";

    const status = message.includes("not found")
      ? 404
      : message.includes("required") || message.includes("No personas")
        ? 400
        : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
