import { canonicalEducation } from "@/lib/persona-education";
import { sortFilterFieldOptions } from "@/lib/persona-filter-sort";
import type { PersonaWithAttributes } from "@/lib/types";
import { canonicalGender, formatPersonaField } from "@/lib/persona-format";

/** Client-side filter state for narrowing the persona list. */
export interface PersonaFilters {
  keyword: string;
  gender: string[];
  location: string[];
  income_bracket: string[];
  occupation: string[];
  education: string[];
  marital_status: string[];
  tech_savviness: string[];
}

export const EMPTY_PERSONA_FILTERS: PersonaFilters = {
  keyword: "",
  gender: [],
  location: [],
  income_bracket: [],
  occupation: [],
  education: [],
  marital_status: [],
  tech_savviness: [],
};

type StructuredFilterField = Exclude<keyof PersonaFilters, "keyword">;

const STRUCTURED_FILTER_FIELDS: StructuredFilterField[] = [
  "gender",
  "location",
  "income_bracket",
  "occupation",
  "education",
  "marital_status",
  "tech_savviness",
];

const FILTER_FIELD_LABELS: Record<StructuredFilterField, string> = {
  gender: "Gender",
  location: "Location",
  income_bracket: "Income",
  occupation: "Occupation",
  education: "Education",
  marital_status: "Marital status",
  tech_savviness: "Tech savviness",
};

/**
 * Build a lowercase search corpus for keyword matching across structured columns,
 * narrative fields, multi-value attributes, and manually assigned tags.
 */
function buildPersonaSearchText(persona: PersonaWithAttributes): string {
  return [
    persona.name,
    persona.occupation,
    persona.location,
    persona.education,
    persona.gender,
    persona.income_bracket,
    persona.marital_status,
    persona.tech_savviness,
    persona.backstory,
    persona.motivations,
    persona.biases,
    persona.communication_style,
    persona.age?.toString(),
    ...persona.attributes.map((attribute) => attribute.attribute),
    ...persona.tags.map((tag) => tag.name),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/**
 * Unique sorted values per structured field, derived from the loaded persona set.
 * Dropdowns only render fields that have at least one non-empty option.
 */
export function getPersonaFilterOptions(
  personas: PersonaWithAttributes[],
): Partial<Record<StructuredFilterField, string[]>> {
  const options: Partial<Record<StructuredFilterField, string[]>> = {};

  for (const field of STRUCTURED_FILTER_FIELDS) {
    const values = new Set<string>();
    for (const persona of personas) {
      const value =
        field === "gender"
          ? canonicalGender(persona.gender)
          : field === "location" ||
              field === "income_bracket" ||
              field === "marital_status"
            ? formatPersonaField(field, persona[field])
            : field === "education"
              ? canonicalEducation(persona.education)
              : persona[field];
      if (value) {
        values.add(value);
      }
    }

    if (values.size > 0) {
      options[field] = sortFilterFieldOptions(field, [...values]);
    }
  }

  return options;
}

export function getPersonaFilterFieldLabel(field: StructuredFilterField): string {
  return FILTER_FIELD_LABELS[field];
}

/** True when any keyword or structured filter is active. */
export function hasActivePersonaFilters(filters: PersonaFilters): boolean {
  if (filters.keyword.trim()) {
    return true;
  }

  return STRUCTURED_FILTER_FIELDS.some((field) => filters[field].length > 0);
}

/**
 * Apply keyword and structured filters to a persona list.
 *
 * Keyword tokens are ANDed — every word must appear somewhere in the profile.
 * Structured filters match when the persona column equals any selected value (OR within
 * a field, AND across fields). An empty selection means no constraint on that field.
 */
export function filterPersonas(
  personas: PersonaWithAttributes[],
  filters: PersonaFilters,
): PersonaWithAttributes[] {
  const keywordTokens = filters.keyword
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return personas.filter((persona) => {
    for (const field of STRUCTURED_FILTER_FIELDS) {
      const selectedValues = filters[field];
      if (
        selectedValues.length > 0 &&
        !selectedValues.some((selected) => {
          const value =
            field === "gender"
              ? canonicalGender(persona.gender)
              : field === "location" ||
                  field === "income_bracket" ||
                  field === "marital_status"
                ? formatPersonaField(field, persona[field])
                : field === "education"
                  ? canonicalEducation(persona.education)
                  : persona[field] ?? "";
          return value.localeCompare(selected, undefined, { sensitivity: "base" }) === 0;
        })
      ) {
        return false;
      }
    }

    if (keywordTokens.length === 0) {
      return true;
    }

    const searchText = buildPersonaSearchText(persona);
    return keywordTokens.every((token) => searchText.includes(token));
  });
}
