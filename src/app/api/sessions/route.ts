import { NextResponse } from "next/server";

import { createSession, listSessions } from "@/lib/sessions";

export async function GET() {
  try {
    const sessions = await listSessions();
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

    if (!body.personaIds || body.personaIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one persona" },
        { status: 400 },
      );
    }

    const session = await createSession({
      title: body.title,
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
