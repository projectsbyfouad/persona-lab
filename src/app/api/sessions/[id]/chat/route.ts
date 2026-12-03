import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { AIConfigurationError } from "@/lib/ai";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { checkLlmRateLimit } from "@/lib/rate-limit";
import { runMultiPersonaResearchTurn } from "@/lib/research";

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
      personaIds?: number[];
      threadRootId?: number | null;
    };
    const message = body.message?.trim();

    if (!message) {
      return NextResponse.json(
        { error: "Message is required" },
        { status: 400 },
      );
    }

    const rawPersonaIds = Array.isArray(body.personaIds)
      ? body.personaIds
      : body.personaId !== undefined
        ? [body.personaId]
        : [];

    const personaIds = rawPersonaIds
      .map((pid) => Number(pid))
      .filter((pid) => Number.isInteger(pid) && pid > 0);

    const threadRootId =
      body.threadRootId != null && Number.isInteger(Number(body.threadRootId))
        ? Number(body.threadRootId)
        : null;

    if (personaIds.length === 0 && threadRootId == null) {
      return NextResponse.json(
        { error: "personaId or personaIds is required" },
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

    const result = await runMultiPersonaResearchTurn(
      sessionId,
      message,
      personaIds,
      { threadRootId },
    );
    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to run research turn:", error);

    if (error instanceof AIConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }

    const message =
      error instanceof Error ? error.message : "Failed to process message";

    const status = message.includes("timed out")
      ? 504
      : message.includes("not found")
      ? 404
      : message.includes("not part of this session") ||
          message.includes("Select at least one persona")
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
