import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { AIConfigurationError } from "@/lib/ai";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { checkLlmRateLimit } from "@/lib/rate-limit";
import {
  generatePersonasFromDescription,
  normalizeGeneratedPersona,
  validateGeneratedPersonas,
} from "@/lib/persona-generation";
import { sanitizeGenerationConstraints } from "@/lib/persona-generation-constraints";
import { createPersonasBulk, listPersonas } from "@/lib/personas";

const MAX_BULK_COUNT = 20;

/**
 * Preview generated personas or persist a user-approved preview.
 *
 * Why: Researchers describe desired cohort qualities instead of hand-authoring each profile.
 * How: Preview requests only generate; save requests validate and transactionally insert.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      count?: number;
      description?: string;
      tagIds?: number[];
      constraints?: unknown;
      action?: "preview" | "save";
      personas?: unknown;
    };

    if (body.action === "save") {
      if (!Array.isArray(body.personas) || body.personas.length < 1 || body.personas.length > MAX_BULK_COUNT) {
        return NextResponse.json({ error: `Choose between 1 and ${MAX_BULK_COUNT} personas to save` }, { status: 400 });
      }
      const tagIds = Array.isArray(body.tagIds)
        ? body.tagIds.map((value) => Number(value))
        : [];
      if (tagIds.some((tagId) => !Number.isInteger(tagId) || tagId < 1)) {
        return NextResponse.json({ error: "Invalid tag id" }, { status: 400 });
      }
      const existing = await listPersonas();
      const approved = validateGeneratedPersonas(
        body.personas.map(normalizeGeneratedPersona),
        existing,
      );
      const personas = await createPersonasBulk(approved, { tagIds });
      return NextResponse.json({ personas }, { status: 201 });
    }

    const count = body.count;
    const description = body.description?.trim() ?? "";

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

    const existing = await listPersonas();
    const constraints = sanitizeGenerationConstraints(body.constraints);
    const generated = await generatePersonasFromDescription(
      count,
      description,
      existing,
      constraints,
    );

    return NextResponse.json({ personas: generated, requestedDescription: description });
  } catch (error) {
    console.error("Failed to generate personas:", error);

    if (error instanceof AIConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }

    const message =
      error instanceof Error ? error.message : "Failed to generate personas";
    if (message.includes("timed out")) {
      return NextResponse.json({ error: message }, { status: 504 });
    }

    if (
      message.includes("Describe the personas") ||
      message.includes("Count must be") ||
      message.includes("Expected") ||
      message.includes("did not match") ||
      message.includes("AI provider") ||
      message.includes("Generated persona") ||
      message.includes("Persona is missing") ||
      message.includes("Invalid persona")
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
      { error: "Failed to generate personas" },
      { status: 500 },
    );
  }
}
