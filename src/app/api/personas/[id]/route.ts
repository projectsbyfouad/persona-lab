import { NextResponse } from "next/server";

import {
  canonicalEducation,
  isAllowedEducationLevel,
} from "@/lib/persona-education";
import {
  deletePersona,
  getPersonaById,
  updatePersonaProfile,
} from "@/lib/personas";
import { setPersonaTags } from "@/lib/tags";
import type { AttributeCategory, CreatePersonaInput, TechSavviness } from "@/lib/types";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const personaId = Number(id);

    if (Number.isNaN(personaId)) {
      return NextResponse.json({ error: "Invalid persona id" }, { status: 400 });
    }

    const persona = await getPersonaById(personaId);
    if (!persona) {
      return NextResponse.json({ error: "Persona not found" }, { status: 404 });
    }

    return NextResponse.json({ persona });
  } catch (error) {
    console.error("Failed to load persona:", error);
    return NextResponse.json(
      { error: "Failed to load persona" },
      { status: 500 },
    );
  }
}

/**
 * Update a persona profile or its assigned tags.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const personaId = Number(id);

    if (Number.isNaN(personaId)) {
      return NextResponse.json({ error: "Invalid persona id" }, { status: 400 });
    }

    const body = (await request.json()) as Record<string, unknown>;

    if ("profile" in body) {
      const profile = parsePersonaProfile(body.profile);
      const persona = await updatePersonaProfile(personaId, profile);
      if (!persona) {
        return NextResponse.json({ error: "Persona not found" }, { status: 404 });
      }
      return NextResponse.json({ persona });
    }

    if (!("tagIds" in body) || !Array.isArray(body.tagIds)) {
      return NextResponse.json(
        { error: "tagIds array is required" },
        { status: 400 },
      );
    }

    const tagIds = body.tagIds.map((value) => Number(value));
    if (tagIds.some((tagId) => !Number.isInteger(tagId) || tagId < 1)) {
      return NextResponse.json(
        { error: "Invalid tag id" },
        { status: 400 },
      );
    }

    await setPersonaTags(personaId, tagIds);
    const persona = await getPersonaById(personaId);
    if (!persona) {
      return NextResponse.json({ error: "Persona not found" }, { status: 404 });
    }

    return NextResponse.json({ persona });
  } catch (error) {
    console.error("Failed to update persona:", error);

    const message =
      error instanceof Error ? error.message : "Failed to update persona";

    if (message.includes("not found")) {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    if (
      message.startsWith("Invalid") ||
      message.startsWith("Enter") ||
      message.startsWith("Choose") ||
      message.startsWith("One or more selected tags") ||
      message.startsWith("Age") ||
      message.startsWith("Each attribute") ||
      message.includes("must be")
    ) {
      return NextResponse.json({ error: message }, { status: 400 });
    }

    return NextResponse.json(
      { error: "Failed to update persona" },
      { status: 500 },
    );
  }
}

const ATTRIBUTE_CATEGORIES: AttributeCategory[] = [
  "value",
  "preference",
  "pain_point",
  "interest",
  "trait",
];
const TECH_SAVVINESS_VALUES: TechSavviness[] = ["low", "moderate", "high", "expert"];

function parsePersonaProfile(value: unknown): CreatePersonaInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid persona profile");
  }
  const profile = value as Record<string, unknown>;
  if (typeof profile.name !== "string" || !profile.name.trim()) {
    throw new Error("Enter a persona name");
  }
  if (profile.name.trim().length > 200) {
    throw new Error("Persona name must be 200 characters or fewer");
  }

  let age: number | null = null;
  if (profile.age != null && profile.age !== "") {
    if (
      typeof profile.age !== "number" ||
      !Number.isInteger(profile.age) ||
      profile.age < 0 ||
      profile.age > 120
    ) {
      throw new Error("Age must be a whole number from 0 to 120");
    }
    age = profile.age;
  }

  const optionalString = (key: string, maxLength = 2000): string | null => {
    const field = profile[key];
    if (field == null) return null;
    if (typeof field !== "string") throw new Error(`Invalid ${key.replaceAll("_", " ")}`);
    const trimmed = field.trim();
    if (trimmed.length > maxLength) {
      throw new Error(`${key.replaceAll("_", " ")} must be ${maxLength} characters or fewer`);
    }
    return trimmed || null;
  };

  const techValue = profile.tech_savviness;
  if (
    techValue != null &&
    techValue !== "" &&
    (typeof techValue !== "string" ||
      !TECH_SAVVINESS_VALUES.includes(techValue as TechSavviness))
  ) {
    throw new Error("Choose a valid tech savviness level");
  }

  const rawAttributes = profile.attributes ?? [];
  if (!Array.isArray(rawAttributes) || rawAttributes.length > 100) {
    throw new Error("Attributes must contain no more than 100 items");
  }
  const seen = new Set<string>();
  const attributes: NonNullable<CreatePersonaInput["attributes"]> = [];
  for (const item of rawAttributes) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("Invalid persona attribute");
    }
    const raw = item as Record<string, unknown>;
    if (
      typeof raw.category !== "string" ||
      !ATTRIBUTE_CATEGORIES.includes(raw.category as AttributeCategory) ||
      typeof raw.attribute !== "string" ||
      !raw.attribute.trim() ||
      raw.attribute.trim().length > 200
    ) {
      throw new Error("Each attribute needs a category and text (up to 200 characters)");
    }
    const attribute = raw.attribute.trim();
    const key = `${raw.category}:${attribute.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      attributes.push({ category: raw.category as AttributeCategory, attribute });
    }
  }

  return {
    name: profile.name.trim(),
    age,
    gender: optionalString("gender", 100),
    occupation: optionalString("occupation", 200),
    location: optionalString("location", 200),
    education: (() => {
      const raw = optionalString("education", 200);
      if (!raw) {
        return null;
      }
      const level = canonicalEducation(raw);
      if (!isAllowedEducationLevel(level)) {
        throw new Error("Choose a valid education level from the list");
      }
      return level;
    })(),
    income_bracket: optionalString("income_bracket", 100),
    marital_status: optionalString("marital_status", 100),
    tech_savviness: (techValue || null) as TechSavviness | null,
    backstory: optionalString("backstory"),
    motivations: optionalString("motivations"),
    biases: optionalString("biases"),
    communication_style: optionalString("communication_style"),
    attributes,
  };
}

/**
 * Soft-delete a persona from the library.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const personaId = Number(id);

    if (Number.isNaN(personaId)) {
      return NextResponse.json({ error: "Invalid persona id" }, { status: 400 });
    }

    const result = await deletePersona(personaId);
    if (result.blockedBySessions) {
      return NextResponse.json(
        {
          error: `Cannot delete this persona because they are part of ${result.affectedSessions} existing ${result.affectedSessions === 1 ? "study" : "studies"}.`,
          affectedSessions: result.affectedSessions,
        },
        { status: 409 },
      );
    }
    if (!result.deleted) {
      return NextResponse.json({ error: "Persona not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, affectedSessions: result.affectedSessions });
  } catch (error) {
    console.error("Failed to delete persona:", error);
    return NextResponse.json(
      { error: "Failed to delete persona" },
      { status: 500 },
    );
  }
}
