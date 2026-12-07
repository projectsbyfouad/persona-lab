import { ALLOWED_EDUCATION_LEVELS } from "@/lib/persona-education";
import { getPersonaFilterOptions } from "@/lib/persona-filters";
import type { PersonaWithAttributes } from "@/lib/types";

/**
 * Pre-selectable demographic constraints applied to every persona in a bulk generation turn.
 *
 * Why: Researchers often want to lock specific dimensions (e.g. age 20-30/30-40 or Male only)
 * without having to repeat them in prose or risk the LLM drifting outside those bounds.
 */
export interface PersonaGenerationConstraints {
  age_range: string[];
  gender: string[];
  location: string[];
  income_bracket: string[];
  occupation: string[];
  education: string[];
  marital_status: string[];
  tech_savviness: string[];
}

export type GenerationConstraintField = keyof PersonaGenerationConstraints;

export const EMPTY_GENERATION_CONSTRAINTS: PersonaGenerationConstraints = {
  age_range: [],
  gender: [],
  location: [],
  income_bracket: [],
  occupation: [],
  education: [],
  marital_status: [],
  tech_savviness: [],
};

export const GENERATION_AGE_RANGES = [
  "18-24",
  "20-30",
  "30-40",
  "40-50",
  "50-60",
  "60+",
] as const;

const GENERATION_GENDERS = ["Female", "Male", "Non-binary"] as const;

const GENERATION_INCOME_BRACKETS = [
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

const GENERATION_MARITAL_STATUSES = [
  "Single",
  "Married",
  "Partnered",
  "Divorced",
  "Widowed",
] as const;

const GENERATION_TECH_SAVVINESS = ["low", "moderate", "high", "expert"] as const;

export const GENERATION_CONSTRAINT_LABELS: Record<GenerationConstraintField, string> = {
  age_range: "Age range",
  gender: "Gender",
  location: "Location",
  income_bracket: "Income",
  occupation: "Occupation",
  education: "Education",
  marital_status: "Marital status",
  tech_savviness: "Tech savviness",
};

const CONSTRAINT_FIELDS: GenerationConstraintField[] = [
  "age_range",
  "gender",
  "income_bracket",
  "education",
  "tech_savviness",
  "marital_status",
  "location",
  "occupation",
];

function mergeUniqueOptions(defaults: readonly string[], existing?: string[]): string[] {
  const seen = new Set<string>(defaults);
  for (const item of existing ?? []) {
    if (item && !seen.has(item)) {
      seen.add(item);
    }
  }
  return [...seen];
}

/**
 * Build pre-selectable options for each generation constraint field, combining
 * canonical defaults with any values already present in the persona library.
 */
export function getGenerationConstraintOptions(
  personas: PersonaWithAttributes[] = [],
): Partial<Record<GenerationConstraintField, string[]>> {
  const existing = getPersonaFilterOptions(personas);

  const options: Partial<Record<GenerationConstraintField, string[]>> = {
    age_range: [...GENERATION_AGE_RANGES],
    gender: mergeUniqueOptions(GENERATION_GENDERS, existing.gender),
    income_bracket: [...GENERATION_INCOME_BRACKETS],
    education: [...ALLOWED_EDUCATION_LEVELS],
    tech_savviness: [...GENERATION_TECH_SAVVINESS],
    marital_status: mergeUniqueOptions(GENERATION_MARITAL_STATUSES, existing.marital_status),
  };

  if (existing.location && existing.location.length > 0) {
    options.location = existing.location;
  }
  if (existing.occupation && existing.occupation.length > 0) {
    options.occupation = existing.occupation;
  }

  return options;
}

/** True when at least one generation constraint has a selected option. */
export function hasActiveGenerationConstraints(
  constraints: Partial<PersonaGenerationConstraints> | null | undefined,
): boolean {
  if (!constraints) return false;
  return CONSTRAINT_FIELDS.some((field) => (constraints[field]?.length ?? 0) > 0);
}

/** Normalize untrusted constraint payloads into clean string arrays. */
export function sanitizeGenerationConstraints(
  raw: unknown,
): PersonaGenerationConstraints {
  const result: PersonaGenerationConstraints = {
    age_range: [],
    gender: [],
    location: [],
    income_bracket: [],
    occupation: [],
    education: [],
    marital_status: [],
    tech_savviness: [],
  };

  if (!raw || typeof raw !== "object") {
    return result;
  }

  const record = raw as Record<string, unknown>;
  for (const field of CONSTRAINT_FIELDS) {
    const value = record[field];
    if (!Array.isArray(value)) continue;
    const cleaned = value
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
    result[field] = [...new Set(cleaned)];
  }

  return result;
}

/**
 * Format active constraints into explicit prompt rules for the LLM.
 * Returns an empty string when no constraints are selected.
 */
export function formatGenerationConstraintsPrompt(
  constraints?: Partial<PersonaGenerationConstraints> | null,
): string {
  if (!constraints) return "";

  const lines: string[] = [];
  if (constraints.age_range?.length) {
    lines.push(
      `- Age range: every persona's age MUST fall within one of these ranges: ${constraints.age_range.join(", ")}.`,
    );
  }
  if (constraints.gender?.length) {
    lines.push(
      `- Gender: every persona MUST have one of these genders: ${constraints.gender.join(", ")}.`,
    );
  }
  if (constraints.location?.length) {
    lines.push(
      `- Location: every persona MUST be located in one of these places: ${constraints.location.join(", ")}.`,
    );
  }
  if (constraints.income_bracket?.length) {
    lines.push(
      `- Income bracket: every persona MUST have one of these income brackets: ${constraints.income_bracket.join(", ")}.`,
    );
  }
  if (constraints.occupation?.length) {
    lines.push(
      `- Occupation: every persona MUST have one of these occupations: ${constraints.occupation.join(", ")}.`,
    );
  }
  if (constraints.education?.length) {
    lines.push(
      `- Education: every persona MUST have one of these education levels: ${constraints.education.join(", ")}.`,
    );
  }
  if (constraints.marital_status?.length) {
    lines.push(
      `- Marital status: every persona MUST have one of these marital statuses: ${constraints.marital_status.join(", ")}.`,
    );
  }
  if (constraints.tech_savviness?.length) {
    lines.push(
      `- Tech savviness: every persona MUST have one of these tech savviness levels: ${constraints.tech_savviness.join(", ")}.`,
    );
  }

  if (lines.length === 0) return "";

  return [
    "HARD DEMOGRAPHIC CONSTRAINTS — every generated persona MUST satisfy ALL of these:",
    ...lines,
  ].join("\n");
}
