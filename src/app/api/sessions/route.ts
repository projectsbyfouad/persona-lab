import { NextResponse } from "next/server";

import { createSession, listSessions } from "@/lib/sessions";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q") ?? undefined;
    const limitParam = searchParams.get("limit");
    const offsetParam = searchParams.get("offset");

    const limit = limitParam ? Number(limitParam) : undefined;
    const offset = offsetParam ? Number(offsetParam) : undefined;

    const sessions = await listSessions({
      query,
      limit: Number.isFinite(limit) ? limit : undefined,
      offset: Number.isFinite(offset) ? offset : undefined,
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
    const body = (await request.json()) as {
      title?: string;
      topic?: string;
      personaIds?: number[];
    };

    const trimmedTitle = body.title?.trim() ?? "";
    if (!trimmedTitle) {
      return NextResponse.json(
        { error: "Session name is required" },
        { status: 400 },
      );
    }

    if (!body.personaIds || body.personaIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one persona" },
        { status: 400 },
      );
    }

    const session = await createSession({
      title: trimmedTitle,
      topic: body.topic,
      personaIds: body.personaIds,
    });

    return NextResponse.json({ session }, { status: 201 });
  } catch (error) {
    console.error("Failed to create session:", error);
    return NextResponse.json(
      { error: "Failed to create session" },
      { status: 500 },
    );
  }
}
