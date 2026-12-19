import { NextResponse } from "next/server";

import { parsePositiveIntId, readJsonObject } from "@/lib/api-validation";
import { deleteSession, getSessionById, updateSession } from "@/lib/sessions";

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

    const session = await getSessionById(sessionId);
    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    return NextResponse.json({ session });
  } catch (error) {
    console.error("Failed to load session:", error);
    return NextResponse.json(
      { error: "Failed to load session" },
      { status: 500 },
    );
  }
}

/**
 * Update session metadata (title, description stored as topic).
 */
export async function PATCH(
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

    if (body.title === undefined && body.topic === undefined) {
      return NextResponse.json(
        { error: "At least one of title or topic is required" },
        { status: 400 },
      );
    }

    let trimmedTitle: string | undefined;
    if (body.title !== undefined) {
      if (typeof body.title !== "string" || !body.title.trim()) {
        return NextResponse.json(
          { error: "Session name cannot be empty" },
          { status: 400 },
        );
      }
      trimmedTitle = body.title.trim();
    }

    if (
      body.topic !== undefined &&
      body.topic !== null &&
      typeof body.topic !== "string"
    ) {
      return NextResponse.json(
        { error: "Session description must be a string or null" },
        { status: 400 },
      );
    }

    const updated = await updateSession(sessionId, {
      title: trimmedTitle,
      topic: body.topic as string | null | undefined,
    });

    if (!updated) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    return NextResponse.json({ session: updated });
  } catch (error) {
    console.error("Failed to update session:", error);
    return NextResponse.json(
      { error: "Failed to update session" },
      { status: 500 },
    );
  }
}

/**
 * Delete a research session and all linked data.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const sessionId = parsePositiveIntId(id);

    if (sessionId === null) {
      return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
    }

    const deleted = await deleteSession(sessionId);
    if (!deleted) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete session:", error);
    return NextResponse.json(
      { error: "Failed to delete session" },
      { status: 500 },
    );
  }
}
