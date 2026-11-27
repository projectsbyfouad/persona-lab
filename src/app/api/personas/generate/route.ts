import { NextResponse } from "next/server";

import { AIConfigurationError } from "@/lib/ai";
import { generatePersonasFromDescription } from "@/lib/persona-generation";
import { createPersonasBulk } from "@/lib/personas";

const MAX_BULK_COUNT = 20;

/**
 * Generate and persist multiple personas from a plain-language brief.
 *
 * Why: Researchers describe desired cohort qualities instead of hand-authoring each profile.
 * How: Configured AI provider JSON response → validate → transactional bulk insert.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      count?: number;
      description?: string;
      folderId?: number | null;
    };

    const count = body.count;
    const description = body.description?.trim() ?? "";
    const folderId = body.folderId ?? null;

    if (
      count == null ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > MAX_BULK_COUNT
    ) {
      return NextResponse.json(
        {
          error: `Enter a whole number between 1 and ${MAX_BULK_COUNT}`,
        },
        { status: 400 },
      );
    }

    if (!description) {
      return NextResponse.json(
        { error: "Describe the personas you want to create" },
        { status: 400 },
      );
    }

    if (
      folderId != null &&
      (!Number.isInteger(folderId) || folderId < 1)
    ) {
      return NextResponse.json(
        { error: "Invalid folder id" },
        { status: 400 },
      );
    }

    const generated = await generatePersonasFromDescription(count, description);
    const personas = await createPersonasBulk(generated, { folderId });

    return NextResponse.json({ personas }, { status: 201 });
  } catch (error) {
    console.error("Failed to generate personas:", error);

    if (error instanceof AIConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }

    const message =
      error instanceof Error ? error.message : "Failed to generate personas";

    if (
      message.includes("Describe the personas") ||
      message.includes("Count must be") ||
      message.includes("Expected") ||
      message.includes("AI provider")
    ) {
      return NextResponse.json({ error: message }, { status: 400 });
    }

    return NextResponse.json(
      { error: "Failed to generate personas" },
      { status: 500 },
    );
  }
}
