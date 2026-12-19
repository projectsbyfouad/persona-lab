import { NextResponse } from "next/server";

import { ApiError, readJsonObject } from "@/lib/api-validation";
import { createTag, listTags } from "@/lib/tags";

/** List all persona tags. */
export async function GET() {
  try {
    const tags = await listTags();
    return NextResponse.json({ tags });
  } catch (error) {
    console.error("Failed to list tags:", error);
    return NextResponse.json(
      { error: "Failed to load tags" },
      { status: 500 },
    );
  }
}

/** Create a tag (or return existing case-insensitive match). */
export async function POST(request: Request) {
  try {
    const parsed = await readJsonObject(request);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const { body } = parsed;

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json(
        { error: "Tag name is required" },
        { status: 400 },
      );
    }

    const tag = await createTag(name);
    return NextResponse.json({ tag }, { status: 201 });
  } catch (error) {
    if (error instanceof ApiError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    const message =
      error instanceof Error ? error.message : "Failed to create tag";
    if (message.includes("50 characters") || message.includes("required")) {
      return NextResponse.json({ error: message }, { status: 400 });
    }

    console.error("Failed to create tag:", error);
    return NextResponse.json(
      { error: "Failed to create tag" },
      { status: 500 },
    );
  }
}
