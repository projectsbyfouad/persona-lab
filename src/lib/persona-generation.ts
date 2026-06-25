import {
  getOpenAIClient,
  getOpenAIModel,
  modelSupportsCustomTemperature,
} from "@/lib/openai";
import type {
  AttributeCategory,
  CreatePersonaAttributeInput,
  CreatePersonaInput,
  TechSavviness,
} from "@/lib/types";

const TECH_SAVVINESS_VALUES: TechSavviness[] = [
  "low",
  "moderate",
  "high",
  "expert",
];

const ATTRIBUTE_CATEGORIES: AttributeCategory[] = [
  "value",
  "preference",
  "pain_point",
  "interest",
  "trait",
];

const MAX_BULK_COUNT = 20;

interface RawGeneratedPersona {
  name?: unknown;
  age?: unknown;
  gender?: unknown;
  occupation?: unknown;
  location?: unknown;
  education?: unknown;
  income_bracket?: unknown;
  marital_status?: unknown;
  tech_savviness?: unknown;
  backstory?: unknown;
  motivations?: unknown;
  biases?: unknown;
  communication_style?: unknown;
  attributes?: unknown;
}

interface RawGenerationResponse {
  personas?: unknown;
}

/**
 * Generate multiple fictional personas from a plain-language brief via OpenAI.
 *
 * Why: Researchers need diverse cohorts quickly without hand-authoring each profile.
 * How: Single structured JSON call; validates and normalizes fields before DB insert.
 */
export async function generatePersonasFromDescription(
  count: number,
  description: string,
): Promise<CreatePersonaInput[]> {
  if (!Number.isInteger(count) || count < 1 || count > MAX_BULK_COUNT) {
    throw new Error(`Count must be an integer between 1 and ${MAX_BULK_COUNT}`);
  }

  const trimmedDescription = description.trim();
  if (!trimmedDescription) {
    throw new Error("Describe the personas you want to create");
  }

  const openai = getOpenAIClient();
  const model = getOpenAIModel();

  const systemPrompt = [
    "You create fictional user personas for synthetic user research.",
    "Each persona must feel distinct — vary age, background, location, and worldview.",
    "Return valid JSON only, no markdown.",
    "",
    "JSON shape:",
    '{ "personas": [ { "name": string, "age": number|null, "gender": string|null,',
    '  "occupation": string|null, "location": string|null, "education": string|null,',
    '  "income_bracket": string|null, "marital_status": string|null,',
    '  "tech_savviness": "low"|"moderate"|"high"|"expert"|null,',
    '  "backstory": string, "motivations": string, "biases": string,',
    '  "communication_style": string,',
    '  "attributes": [ { "category": "value"|"preference"|"pain_point"|"interest"|"trait",',
    '    "attribute": string } ] } ] }',
    "",
    "Include 3–6 attributes per persona across varied categories.",
    "Narrative fields should be concise (1–3 sentences each) but specific and opinionated.",
  ].join("\n");

  const userPrompt = [
    `Create exactly ${count} persona${count === 1 ? "" : "s"}.`,
    "",
    "Researcher's brief:",
    trimmedDescription,
  ].join("\n");

  const completion = await openai.chat.completions.create({
    model,
    ...(modelSupportsCustomTemperature(model) ? { temperature: 0.9 } : {}),
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw new Error("OpenAI returned an empty response");
  }

  let parsed: RawGenerationResponse;
  try {
    parsed = JSON.parse(content) as RawGenerationResponse;
  } catch {
    throw new Error("OpenAI returned invalid JSON");
  }

  if (!Array.isArray(parsed.personas) || parsed.personas.length === 0) {
    throw new Error("OpenAI did not return any personas");
  }

  const personas = parsed.personas.map(normalizeGeneratedPersona);

  if (personas.length < count) {
    throw new Error(
      `Expected ${count} personas but received ${personas.length}. Try again.`,
    );
  }

  return personas.slice(0, count);
}

function normalizeGeneratedPersona(raw: unknown): CreatePersonaInput {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid persona object in OpenAI response");
  }

  const persona = raw as RawGeneratedPersona;

  const name = normalizeRequiredString(persona.name, "name");
  const age = normalizeAge(persona.age);
  const techSavviness = normalizeTechSavviness(persona.tech_savviness);
  const attributes = normalizeAttributes(persona.attributes);

  return {
    name,
    age,
    gender: normalizeOptionalString(persona.gender),
    occupation: normalizeOptionalString(persona.occupation),
    location: normalizeOptionalString(persona.location),
    education: normalizeOptionalString(persona.education),
    income_bracket: normalizeOptionalString(persona.income_bracket),
    marital_status: normalizeOptionalString(persona.marital_status),
    tech_savviness: techSavviness,
    backstory: normalizeOptionalString(persona.backstory),
    motivations: normalizeOptionalString(persona.motivations),
    biases: normalizeOptionalString(persona.biases),
    communication_style: normalizeOptionalString(persona.communication_style),
    attributes,
  };
}

function normalizeRequiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Persona is missing a valid ${field}`);
  }
  return value.trim();
}

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeAge(value: unknown): number | null {
  if (value == null || value === "") {
    return null;
  }

  const age = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(age) || age < 0 || age > 120) {
    return null;
  }

  return age;
}

function normalizeTechSavviness(value: unknown): TechSavviness | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  return TECH_SAVVINESS_VALUES.includes(normalized as TechSavviness)
    ? (normalized as TechSavviness)
    : null;
}

function normalizeAttributes(value: unknown): CreatePersonaAttributeInput[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  const attributes: CreatePersonaAttributeInput[] = [];

  for (const item of value) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const raw = item as { category?: unknown; attribute?: unknown };
    if (typeof raw.category !== "string" || typeof raw.attribute !== "string") {
      continue;
    }

    const category = raw.category.trim().toLowerCase();
    const attribute = raw.attribute.trim();

    if (
      !ATTRIBUTE_CATEGORIES.includes(category as AttributeCategory) ||
      !attribute
    ) {
      continue;
    }

    const key = `${category}:${attribute.toLowerCase()}`;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    attributes.push({
      category: category as AttributeCategory,
      attribute,
    });
  }

  return attributes;
}
