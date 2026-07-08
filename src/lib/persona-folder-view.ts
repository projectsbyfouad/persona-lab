import type { PersonaWithAttributes } from "@/lib/types";

/** Which slice of the persona library the user is browsing. */
export type FolderView =
  | { type: "all" }
  | { type: "unfiled" }
  | { type: "folder"; folderId: number };

export interface PersonaFolderCounts {
  all: number;
  unfiled: number;
  byFolder: Record<number, number>;
}

/**
 * Restrict personas to the active folder view.
 *
 * Why: Session selection and the library share the same folder semantics.
 * How: Direct folder match only — subfolders are separate views, matching the library.
 */
export function filterByFolderView(
  personas: PersonaWithAttributes[],
  view: FolderView,
): PersonaWithAttributes[] {
  switch (view.type) {
    case "all":
      return personas;
    case "unfiled":
      return personas.filter((persona) => persona.folder_id == null);
    case "folder":
      return personas.filter((persona) => persona.folder_id === view.folderId);
  }
}

/** Count personas for All, Unfiled, and each folder id (direct members only). */
export function buildPersonaCounts(
  personas: PersonaWithAttributes[],
): PersonaFolderCounts {
  const byFolder: Record<number, number> = {};

  for (const persona of personas) {
    if (persona.folder_id != null) {
      byFolder[persona.folder_id] = (byFolder[persona.folder_id] ?? 0) + 1;
    }
  }

  return {
    all: personas.length,
    unfiled: personas.filter((persona) => persona.folder_id == null).length,
    byFolder,
  };
}

/** Contextual empty state when folder scoping yields no personas. */
export function folderViewEmptyMessage(view: FolderView): string {
  switch (view.type) {
    case "folder":
      return "No personas in this folder.";
    case "unfiled":
      return "No unfiled personas.";
    case "all":
      return "No personas match your filters. Try different keywords or clear the filters.";
  }
}
