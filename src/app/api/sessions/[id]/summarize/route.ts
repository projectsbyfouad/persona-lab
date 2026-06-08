import { NextResponse } from "next/server";

import { summarizeConversation } from "@/lib/research";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const sessionId = Number(id);

    if (Number.isNaN(sessionId)) {
      return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
    }

    const result = await summarizeConversation(sessionId);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to summarize conversation:", error);

    const message =
      error instanceof Error ? error.message : "Failed to summarize conversation";

    const status = message.includes("not found")
      ? 404
      : message.includes("No conversation")
        ? 400
        : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
