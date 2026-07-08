"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { PersonaFolderNav } from "@/components/PersonaFolderNav";
import { PersonaFilterBar } from "@/components/PersonaFilterBar";
import { PersonaMasterDetail } from "@/components/PersonaMasterDetail";
import {
  buildPersonaCounts,
  filterByFolderView,
  folderViewEmptyMessage,
  type FolderView,
} from "@/lib/persona-folder-view";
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
        : folderViewEmptyMessage(folderView);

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
