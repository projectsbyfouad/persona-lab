import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { AIConfigurationError } from "@/lib/ai";
import {
  ApiError,
  parsePositiveIntId,
  parsePositiveIntIdList,
  readJsonObject,
} from "@/lib/api-validation";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { checkLlmRateLimit } from "@/lib/rate-limit";
import { runMultiPersonaResearchTurn } from "@/lib/research";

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

    const message =
      typeof body.message === "string" ? body.message.trim() : "";

    if (!message) {
      return NextResponse.json(
        { error: "Message is required" },
        { status: 400 },
      );
    }

    let personaIds: number[];
    if (body.personaIds !== undefined) {
      const parsedIds = parsePositiveIntIdList(body.personaIds);
      if (!parsedIds.ok) {
        return NextResponse.json(
          { error: "Invalid personaIds" },
          { status: 400 },
        );
      }
      personaIds = parsedIds.ids;
    } else if (body.personaId !== undefined) {
      const parsedId = parsePositiveIntId(body.personaId);
      if (parsedId === null) {
        return NextResponse.json(
          { error: "Invalid personaId" },
          { status: 400 },
        );
      }
      personaIds = [parsedId];
    } else {
      personaIds = [];
    }

    let threadRootId: number | null = null;
    if (body.threadRootId !== undefined && body.threadRootId !== null) {
      const parsedThreadRootId = parsePositiveIntId(body.threadRootId);
      if (parsedThreadRootId === null) {
        return NextResponse.json(
          { error: "Invalid threadRootId" },
          { status: 400 },
        );
      }
      threadRootId = parsedThreadRootId;
    }

    if (personaIds.length === 0) {
      return NextResponse.json(
        { error: "personaId or personaIds is required" },
        { status: 400 },
      );
    }

    if (threadRootId != null && personaIds.length !== 1) {
      return NextResponse.json(
        { error: "Thread replies target exactly one persona" },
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
    if (error instanceof ApiError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    console.error("Failed to run research turn:", error);

    if (error instanceof AIConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }

    const message =
      error instanceof Error ? error.message : "Failed to process message";

    if (message.includes("timed out")) {
      return NextResponse.json({ error: message }, { status: 504 });
    }
    if (message.includes("not found")) {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    if (
      message.includes("not part of this session") ||
      message.includes("Select at least one persona") ||
      message.includes("Thread replies target") ||
      message.includes("Invalid thread root") ||
      message.includes("does not match this thread")
    ) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    if (message.includes("API returned")) {
      return NextResponse.json(
        { error: `AI provider failed after retries: ${message}` },
        { status: 502 },
      );
    }

    return NextResponse.json(
      { error: "Failed to process message" },
      { status: 500 },
    );
  }
}
