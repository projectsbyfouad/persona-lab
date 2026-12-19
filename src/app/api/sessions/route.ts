import { NextResponse } from "next/server";

import {
  ApiError,
  parseNonNegativeInt,
  parsePositiveIntId,
  parsePositiveIntIdList,
  readJsonObject,
} from "@/lib/api-validation";
import { createSession, listSessions } from "@/lib/sessions";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q") ?? undefined;
    const limitParam = searchParams.get("limit");
    const offsetParam = searchParams.get("offset");

    let limit: number | undefined;
    if (limitParam !== null) {
      const parsedLimit = parsePositiveIntId(limitParam);
      if (parsedLimit === null) {
        return NextResponse.json(
          { error: "limit must be a positive integer" },
          { status: 400 },
        );
      }
      limit = parsedLimit;
    }

    let offset: number | undefined;
    if (offsetParam !== null) {
      const parsedOffset = parseNonNegativeInt(offsetParam);
      if (parsedOffset === null) {
        return NextResponse.json(
          { error: "offset must be a non-negative integer" },
          { status: 400 },
        );
      }
      offset = parsedOffset;
    }

    const sessions = await listSessions({
      query,
      limit,
      offset,
    });
    return NextResponse.json({ sessions });
  } catch (error) {
    console.error("Failed to list sessions:", error);
    return NextResponse.json(
      { error: "Failed to load sessions" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const parsed = await readJsonObject(request);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const { body } = parsed;

    const trimmedTitle =
      typeof body.title === "string" ? body.title.trim() : "";
    if (!trimmedTitle) {
      return NextResponse.json(
        { error: "Session name is required" },
        { status: 400 },
      );
    }

    if (
      body.topic !== undefined &&
      body.topic !== null &&
      typeof body.topic !== "string"
    ) {
      return NextResponse.json(
        { error: "Session description must be a string" },
        { status: 400 },
      );
    }

    const parsedPersonaIds = parsePositiveIntIdList(body.personaIds);
    if (!parsedPersonaIds.ok || parsedPersonaIds.ids.length === 0) {
      return NextResponse.json(
        {
          error: !Array.isArray(body.personaIds) || body.personaIds.length === 0
            ? "Select at least one persona"
            : "Invalid persona id",
        },
        { status: 400 },
      );
    }

    const session = await createSession({
      title: trimmedTitle,
      topic: typeof body.topic === "string" ? body.topic : undefined,
      personaIds: parsedPersonaIds.ids,
    });

    return NextResponse.json({ session }, { status: 201 });
  } catch (error) {
    if (error instanceof ApiError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    console.error("Failed to create session:", error);
    return NextResponse.json(
      { error: "Failed to create session" },
      { status: 500 },
    );
  }
}
