import {
  EMPTY_PERSONA_FILTERS,
  type PersonaFilters,
} from "@/lib/persona-filters";

const STRUCTURED_FILTER_KEYS: Array<Exclude<keyof PersonaFilters, "keyword">> = [
  "gender",
  "location",
  "income_bracket",
  "occupation",
  "education",
  "marital_status",
  "tech_savviness",
];

export interface PersonaLibraryUrlState {
  tagId: number | null;
  filters: PersonaFilters;
  activePersonaId: number | null;
}

/**
 * Parse `/personas` URL query parameters into tag filter, filters, and active persona ID.
 *
 * Why: Keeping library state in search params preserves context across refreshes,
 * back/forward navigation, and shared links.
 */
export function parsePersonaLibrarySearchParams(
  searchParams: Pick<URLSearchParams, "get" | "getAll">,
  fallbackPersonaId: number | null,
): PersonaLibraryUrlState {
  const tagParam = searchParams.get("tag");
  const parsedTagId = tagParam ? Number(tagParam) : NaN;
  const tagId = Number.isInteger(parsedTagId) && parsedTagId > 0 ? parsedTagId : null;

  const filters: PersonaFilters = {
    ...EMPTY_PERSONA_FILTERS,
    keyword: searchParams.get("q") ?? "",
  };

  for (const key of STRUCTURED_FILTER_KEYS) {
    const values = searchParams
      .getAll(key)
      .map((value) => value.trim())
      .filter(Boolean);
    if (values.length > 0) {
      filters[key] = values;
    }
  }

  const personaParam = searchParams.get("persona");
  const parsedPersonaId = personaParam ? Number(personaParam) : NaN;
  const activePersonaId =
    Number.isInteger(parsedPersonaId) && parsedPersonaId > 0
      ? parsedPersonaId
      : fallbackPersonaId;

  return {
    tagId,
    filters,
    activePersonaId,
  };
}

/**
 * Serialize tag filter, filters, and active persona ID back into a URLSearchParams instance.
 */
export function buildPersonaLibrarySearchParams(
  state: PersonaLibraryUrlState,
): URLSearchParams {
  const params = new URLSearchParams();

  if (state.tagId != null) {
    params.set("tag", String(state.tagId));
  }

  const trimmedKeyword = state.filters.keyword.trim();
  if (trimmedKeyword) {
    params.set("q", trimmedKeyword);
  }

  for (const key of STRUCTURED_FILTER_KEYS) {
    for (const value of state.filters[key]) {
      params.append(key, value);
    }
  }

  if (state.activePersonaId != null) {
    params.set("persona", String(state.activePersonaId));
  }

  return params;
}
