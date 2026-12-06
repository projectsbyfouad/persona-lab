import { NextResponse } from "next/server";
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
    const body = (await request.json()) as { name?: unknown };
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
    const message =
      error instanceof Error ? error.message : "Failed to create tag";
    const status = message.includes("50 characters") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
