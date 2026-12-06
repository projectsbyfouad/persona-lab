import type { PersonaWithAttributes } from "@/lib/types";

/** Counts and filtering for the library's flat, many-to-many tag navigation. */
export interface PersonaTagCounts {
  all: number;
  byTag: Record<number, number>;
}

/** Build tag counts from the current persona set for navigation labels. */
export function buildPersonaTagCounts(
  personas: PersonaWithAttributes[],
): PersonaTagCounts {
  const byTag: Record<number, number> = {};
  for (const persona of personas) {
    for (const tag of persona.tags) {
      byTag[tag.id] = (byTag[tag.id] ?? 0) + 1;
    }
  }
  return { all: personas.length, byTag };
}

/** Keep personas assigned to the selected tag; a null tag shows the full library. */
export function filterByTag(
  personas: PersonaWithAttributes[],
  tagId: number | null,
): PersonaWithAttributes[] {
  if (tagId == null) return personas;
  return personas.filter((persona) => persona.tags.some((tag) => tag.id === tagId));
}
