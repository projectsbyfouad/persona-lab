import { NextResponse } from "next/server";

import { runResearchTurn } from "@/lib/research";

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

    const body = (await request.json()) as { message?: string };
    const message = body.message?.trim();

    if (!message) {
      return NextResponse.json(
        { error: "Message is required" },
        { status: 400 },
      );
    }

    const result = await runResearchTurn(sessionId, message);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to run research turn:", error);

    const message =
      error instanceof Error ? error.message : "Failed to process message";

    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
