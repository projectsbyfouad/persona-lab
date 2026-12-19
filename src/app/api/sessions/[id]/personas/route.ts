import { NextResponse } from "next/server";

import {
  ApiError,
  parsePositiveIntId,
  parsePositiveIntIdList,
  readJsonObject,
} from "@/lib/api-validation";
import { addSessionPersonas, removeSessionPersonas } from "@/lib/sessions";

/**
 * Add personas to an existing research session.
 */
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

    const parsedPersonaIds = parsePositiveIntIdList(body.personaIds);
    if (!parsedPersonaIds.ok || parsedPersonaIds.ids.length === 0) {
      return NextResponse.json(
        {
          error: !Array.isArray(body.personaIds) || body.personaIds.length === 0
            ? "Select at least one persona to add"
            : "Invalid persona id",
        },
        { status: 400 },
      );
    }

    const session = await addSessionPersonas(sessionId, parsedPersonaIds.ids);
    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    return NextResponse.json({ session });
  } catch (error) {
    if (error instanceof ApiError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    console.error("Failed to add session personas:", error);
    return NextResponse.json(
      { error: "Failed to add personas to session" },
      { status: 500 },
    );
  }
}

/**
 * Remove personas from an existing research session.
 */
export async function DELETE(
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

    const parsedPersonaIds = parsePositiveIntIdList(body.personaIds);
    if (!parsedPersonaIds.ok || parsedPersonaIds.ids.length === 0) {
      return NextResponse.json(
        {
          error: !Array.isArray(body.personaIds) || body.personaIds.length === 0
            ? "Select at least one persona to remove"
            : "Invalid persona id",
        },
        { status: 400 },
      );
    }

    const session = await removeSessionPersonas(
      sessionId,
      parsedPersonaIds.ids,
    );
    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    return NextResponse.json({ session });
  } catch (error) {
    if (error instanceof ApiError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    console.error("Failed to remove session personas:", error);
    return NextResponse.json(
      { error: "Failed to remove personas from session" },
      { status: 500 },
    );
  }
}
