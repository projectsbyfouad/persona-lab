import { NextResponse } from "next/server";

import { addSessionPersonas } from "@/lib/sessions";

/**
 * Add personas to an existing research session.
 */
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

    const body = (await request.json()) as { personaIds?: number[] };

    if (!body.personaIds || body.personaIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one persona to add" },
        { status: 400 },
      );
    }

    const session = await addSessionPersonas(sessionId, body.personaIds);
    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    return NextResponse.json({ session });
  } catch (error) {
    console.error("Failed to add session personas:", error);
    return NextResponse.json(
      { error: "Failed to add personas to session" },
      { status: 500 },
    );
  }
}
