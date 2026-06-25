import { NextResponse } from "next/server";

import { runResearchTurn } from "@/lib/research";
import { getSessionById } from "@/lib/sessions";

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

    const body = (await request.json()) as {
      message?: string;
      personaId?: number;
    };
    const message = body.message?.trim();
    const personaId = body.personaId;

    if (!message) {
      return NextResponse.json(
        { error: "Message is required" },
        { status: 400 },
      );
    }

    if (personaId === undefined || Number.isNaN(Number(personaId))) {
      return NextResponse.json(
        { error: "personaId is required" },
        { status: 400 },
      );
    }

    const session = await getSessionById(sessionId);
    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    if (!session.persona_ids.includes(personaId)) {
      return NextResponse.json(
        { error: "Persona is not part of this session" },
        { status: 400 },
      );
    }

    const result = await runResearchTurn(sessionId, message, personaId);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to run research turn:", error);

    const message =
      error instanceof Error ? error.message : "Failed to process message";

    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
