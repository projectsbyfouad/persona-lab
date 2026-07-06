"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import {
  PersonaFolderNav,
  type FolderView,
} from "@/components/PersonaFolderNav";
import { PersonaFilterBar } from "@/components/PersonaFilterBar";
import { PersonaMasterDetail } from "@/components/PersonaMasterDetail";
import {
  EMPTY_PERSONA_FILTERS,
  filterPersonas,
  type PersonaFilters,
} from "@/lib/persona-filters";
import type { PersonaFolderTreeNode, PersonaWithAttributes } from "@/lib/types";

interface PersonaLibraryProps {
  personas: PersonaWithAttributes[];
  folderTree: PersonaFolderTreeNode[];
}

function filterByFolderView(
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

function buildPersonaCounts(personas: PersonaWithAttributes[]) {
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

/**
 * Client-side persona browser with folder navigation, filtering, and master-detail layout.
 */
export function PersonaLibrary({ personas, folderTree }: PersonaLibraryProps) {
  const router = useRouter();
  const [folderView, setFolderView] = useState<FolderView>({ type: "all" });
  const [filters, setFilters] = useState<PersonaFilters>(EMPTY_PERSONA_FILTERS);
  const [activePersonaId, setActivePersonaId] = useState<number | null>(
    personas[0]?.id ?? null,
  );

  const folderScopedPersonas = useMemo(
    () => filterByFolderView(personas, folderView),
    [personas, folderView],
  );

  const filteredPersonas = useMemo(
    () => filterPersonas(folderScopedPersonas, filters),
    [folderScopedPersonas, filters],
  );

  const personaCounts = useMemo(
    () => buildPersonaCounts(personas),
    [personas],
  );

  const emptyMessage =
    folderView.type === "folder"
      ? "No personas in this folder yet. Generate some above and choose this folder, or move personas here later."
      : folderView.type === "unfiled"
        ? "No unfiled personas. Everything is organized into folders."
        : "No personas match your filters. Try different keywords or clear the filters.";

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <div className="w-full shrink-0 lg:w-56">
        <PersonaFolderNav
          tree={folderTree}
          view={folderView}
          onViewChange={setFolderView}
          personaCounts={personaCounts}
        />
      </div>

      <div className="min-w-0 flex-1 space-y-4">
        <PersonaFilterBar
          personas={folderScopedPersonas}
          filters={filters}
          onFiltersChange={setFilters}
          filteredCount={filteredPersonas.length}
        />

        <PersonaMasterDetail
          personas={filteredPersonas}
          activePersonaId={activePersonaId}
          onActivePersonaChange={setActivePersonaId}
          folderTree={folderTree}
          onPersonaMoved={() => router.refresh()}
          onPersonaDeleted={() => router.refresh()}
          emptyMessage={emptyMessage}
        />
      </div>
    </div>
  );
}
