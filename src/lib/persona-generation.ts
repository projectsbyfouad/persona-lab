import { generateText } from "@/lib/ai";
import {
  ALLOWED_EDUCATION_LEVELS,
  canonicalEducation,
  isAllowedEducationLevel,
} from "@/lib/persona-education";
import { canonicalGender, formatIncomeRange } from "@/lib/persona-format";
import {
  formatGenerationConstraintsPrompt,
  type PersonaGenerationConstraints,
} from "@/lib/persona-generation-constraints";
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
export const ALLOWED_INCOME_BRACKETS = [
  "<$20k",
  "$20k–$40k",
  "$40k–$60k",
  "$60k–$80k",
  "$80k–$100k",
  "$100k–$150k",
  "$150k–$200k",
  "$200k–$250k",
  "$250k+",
] as const;

type ExistingPersonaIdentity = { name: string; occupation: string | null };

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
 * Generate multiple fictional personas from a plain-language brief via the configured AI provider.
 *
 * Why: Researchers need diverse cohorts quickly without hand-authoring each profile.
 * How: Single JSON-mode AI call; validates and normalizes fields before DB insert.
 */
export async function generatePersonasFromDescription(
  count: number,
  description: string,
  existingPersonas: ExistingPersonaIdentity[] = [],
  constraints?: Partial<PersonaGenerationConstraints> | null,
): Promise<CreatePersonaInput[]> {
  if (!Number.isInteger(count) || count < 1 || count > MAX_BULK_COUNT) {
    throw new Error(`Count must be an integer between 1 and ${MAX_BULK_COUNT}`);
  }

  const trimmedDescription = description.trim();
  if (!trimmedDescription) {
    throw new Error("Describe the personas you want to create");
  }

  const systemPrompt = [
    "You create fictional user personas for synthetic user research.",
    "The researcher's cohort brief is a hard specification, not inspiration.",
    "Every persona MUST fit every population, age, lifestyle, and interest constraint in the brief.",
    "Do not substitute unrelated occupations, age groups, or life situations for variety.",
    "Keep any explicitly requested age range/decade exact. Diversity is only allowed within the requested cohort.",
    "Use the brief's stated interests and needs in each persona's motivations and attributes.",
    "Before returning JSON, check every persona against the brief and replace any mismatch.",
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
    `Required income bracket: choose exactly one of ${ALLOWED_INCOME_BRACKETS.join(", ")}.`,
    `Required education level: choose exactly one of ${ALLOWED_EDUCATION_LEVELS.join("; ")}. Do not include major, field of study, or school name.`,
    "Every structured demographic field must be present and non-empty (age, gender, occupation, location, education, income_bracket, marital_status, tech_savviness).",
    "Age must be a plausible integer from 18 through 100. Gender must be Female, Male, or Non-binary.",
    "All narrative fields (backstory, motivations, biases, communication_style) must be specific and non-empty.",
    "Include at least one attribute in each category: value, preference, pain_point, and interest. Add optional trait attributes if useful.",
    "Narrative fields should be concise (1–3 sentences each) but specific and opinionated.",
  ].join("\n");

  const constraintsPrompt = formatGenerationConstraintsPrompt(constraints);

  const userPrompt = [
    `Create exactly ${count} persona${count === 1 ? "" : "s"}.`,
    "",
    "REQUIRED COHORT — follow this description literally for every persona:",
    trimmedDescription,
    constraintsPrompt ? `\n${constraintsPrompt}` : null,
    existingPersonas.length > 0
      ? `Do not reuse these existing persona name/occupation pairs: ${existingPersonas
          .slice(0, 50)
          .map((persona) => `${persona.name} — ${persona.occupation ?? "unspecified occupation"}`)
          .join("; ")}`
      : null,
    "",
    "Restate the cohort constraints internally, then generate only people who satisfy them.",
    "Do not broaden the cohort or introduce people merely because they make the set more diverse.",
  ]
    .filter((line) => line !== null)
    .join("\n");

  const content = await generateText({
    system: systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
    maxTokens: 4000,
    temperature: 0.9,
    json: true,
  });

  if (!content) {
    throw new Error("AI provider returned an empty response");
  }

  let parsed: RawGenerationResponse;
  try {
    parsed = JSON.parse(content) as RawGenerationResponse;
  } catch {
    throw new Error("AI provider returned invalid JSON");
  }

  if (!Array.isArray(parsed.personas) || parsed.personas.length === 0) {
    throw new Error("AI provider did not return any personas");
  }

  const personas = parsed.personas.map(normalizeGeneratedPersona);

  if (personas.length < count) {
    throw new Error(
      `Expected ${count} personas but received ${personas.length}. Try again.`,
    );
  }

  const selectedPersonas = personas.slice(0, count);
  validateCohortFit(selectedPersonas, trimmedDescription);
  return validateGeneratedPersonas(selectedPersonas, existingPersonas);
}

/** Enforce complete generated profiles and unique name/occupation identities. */
export function validateGeneratedPersonas(
  personas: CreatePersonaInput[],
  existingPersonas: ExistingPersonaIdentity[] = [],
): CreatePersonaInput[] {
  const seen = new Set(
    existingPersonas.map((persona) =>
      getPersonaIdentityKey(persona.name, persona.occupation),
    ),
  );

  return personas.map((persona) => {
    const requiredFields: Array<[string, string | null | undefined]> = [
      ["occupation", persona.occupation],
      ["location", persona.location],
      ["education", persona.education],
      ["income bracket", persona.income_bracket],
      ["marital status", persona.marital_status],
      ["backstory", persona.backstory],
      ["motivations", persona.motivations],
      ["biases", persona.biases],
      ["communication style", persona.communication_style],
    ];
    const missingField = requiredFields.find(([, value]) => !value?.trim());
    if (missingField) {
      throw new Error(`Generated persona "${persona.name}" is missing ${missingField[0]}.`);
    }
    if (persona.age == null || persona.age < 18 || persona.age > 100) {
      throw new Error(`Generated persona "${persona.name}" must have an age from 18 to 100.`);
    }

    const gender = canonicalGender(persona.gender);
    if (gender !== "Female" && gender !== "Male" && gender !== "Non-binary") {
      throw new Error(`Generated persona "${persona.name}" must use Female, Male, or Non-binary gender.`);
    }

    const income = formatIncomeRange(persona.income_bracket);
    if (!(ALLOWED_INCOME_BRACKETS as readonly string[]).includes(income)) {
      throw new Error(`Generated persona "${persona.name}" has an income bracket outside the allowed bands.`);
    }

    const education = canonicalEducation(persona.education);
    if (!education || !isAllowedEducationLevel(education)) {
      throw new Error(`Generated persona "${persona.name}" must use one of the standard education levels.`);
    }

    if (!persona.tech_savviness || !TECH_SAVVINESS_VALUES.includes(persona.tech_savviness)) {
      throw new Error(`Generated persona "${persona.name}" is missing tech savviness.`);
    }

    const categories = new Set((persona.attributes ?? []).map((item) => item.category));
    const requiredCategories: AttributeCategory[] = [
      "value",
      "preference",
      "pain_point",
      "interest",
    ];
    const missingCategory = requiredCategories.find((category) => !categories.has(category));
    if (missingCategory) {
      throw new Error(`Generated persona "${persona.name}" is missing the ${missingCategory} attribute category.`);
    }

    const identityKey = getPersonaIdentityKey(persona.name, persona.occupation ?? null);
    if (seen.has(identityKey)) {
      throw new Error(
        `Generated persona duplicated the name/occupation "${persona.name} — ${persona.occupation}". Regenerate to get distinct profiles.`,
      );
    }
    seen.add(identityKey);
    return { ...persona, gender, income_bracket: income, education };
  });
}

function getPersonaIdentityKey(name: string, occupation: string | null): string {
  const normalize = (value: string) =>
    value
      .normalize("NFKD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  return `${normalize(name)}|${normalize(occupation ?? "")}`;
}

function validateCohortFit(
  personas: CreatePersonaInput[],
  description: string,
): void {
  const decade = description.match(/\btheir\s+(teens|twenties|thirties|forties|fifties|sixties|seventies|eighties|nineties|\d{2}s)\b/i);
  if (decade) {
    const start =
      /^\d{2}s$/i.test(decade[1])
        ? Number(decade[1].slice(0, 2))
        : ({
            teens: 10,
            twenties: 20,
            thirties: 30,
            forties: 40,
            fifties: 50,
            sixties: 60,
            seventies: 70,
            eighties: 80,
            nineties: 90,
          }[decade[1].toLowerCase()] ?? null);
    if (
      start != null &&
      personas.some((persona) => persona.age == null || persona.age < start || persona.age >= start + 10)
    ) {
      throw new Error("Generated personas did not match the requested age cohort. Try again.");
    }
  }

  if (/\bparents?\b/i.test(description)) {
    const hasParenthoodContext = (persona: CreatePersonaInput) => {
      const profile = [
        persona.backstory,
        persona.motivations,
        persona.occupation,
        ...(persona.attributes ?? []).map((attribute) => attribute.attribute),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return /\b(parent|mother|mom|father|dad|child|children|kid|kids|family)\b/.test(profile);
    };
    if (personas.some((persona) => !hasParenthoodContext(persona))) {
      throw new Error("Generated personas did not match the requested parent cohort. Try again.");
    }
  }
}

export function normalizeGeneratedPersona(raw: unknown): CreatePersonaInput {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid persona object in AI response");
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
    education: (() => {
      const raw = normalizeOptionalString(persona.education);
      return raw ? canonicalEducation(raw) || raw : null;
    })(),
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
