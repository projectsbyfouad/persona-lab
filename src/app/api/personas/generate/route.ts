import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { AIConfigurationError } from "@/lib/ai";
import {
  ApiError,
  parsePositiveIntIdList,
  readJsonObject,
} from "@/lib/api-validation";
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
    const parsed = await readJsonObject(request);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const { body } = parsed;

    if (
      body.action !== undefined &&
      body.action !== "preview" &&
      body.action !== "save"
    ) {
      return NextResponse.json(
        { error: 'Invalid action; expected "preview" or "save"' },
        { status: 400 },
      );
    }

    if (body.action === "save") {
      if (
        !Array.isArray(body.personas) ||
        body.personas.length < 1 ||
        body.personas.length > MAX_BULK_COUNT
      ) {
        return NextResponse.json(
          { error: `Choose between 1 and ${MAX_BULK_COUNT} personas to save` },
          { status: 400 },
        );
      }

      let tagIds: number[] = [];
      if (body.tagIds !== undefined) {
        const parsedTags = parsePositiveIntIdList(body.tagIds);
        if (!parsedTags.ok) {
          return NextResponse.json({ error: "Invalid tag id" }, { status: 400 });
        }
        tagIds = parsedTags.ids;
      }

      const normalized = body.personas.map(normalizeGeneratedPersona);
      // Validate duplicate name/occupation identities inside the insert transaction
      // under an advisory lock so concurrent save requests cannot race past uniqueness.
      const personas = await createPersonasBulk(normalized, {
        tagIds,
        validateAgainstExisting: (existing) =>
          validateGeneratedPersonas(normalized, existing),
      });
      return NextResponse.json({ personas }, { status: 201 });
    }

    const count = body.count;
    if (
      typeof count !== "number" ||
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

    const description =
      typeof body.description === "string" ? body.description.trim() : "";
    if (!description) {
      return NextResponse.json(
        { error: "Describe the personas you want to create" },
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
    if (error instanceof ApiError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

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
      message.includes("Invalid persona") ||
      message.startsWith("One or more selected tags")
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
