"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { BulkPersonaGenerator } from "@/components/BulkPersonaGenerator";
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
  hasActivePersonaFilters,
  filterPersonas,
  type PersonaFilters,
} from "@/lib/persona-filters";
import {
  buildPersonaLibrarySearchParams,
  parsePersonaLibrarySearchParams,
} from "@/lib/persona-url-state";
import type { PersonaFolderTreeNode, PersonaWithAttributes } from "@/lib/types";

const PERSONA_FILTER_SESSION_KEY = "persona-library-context";

interface PersonaLibraryProps {
  personas: PersonaWithAttributes[];
  folderTree: PersonaFolderTreeNode[];
}

/**
 * Client-side persona browser with folder navigation, filtering, URL-synced state,
 * and master-detail layout.
 */
export function PersonaLibrary({ personas, folderTree }: PersonaLibraryProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const restoredInitialContextRef = useRef(false);

  const initialUrlState = useMemo(
    () => parsePersonaLibrarySearchParams(searchParams, personas[0]?.id ?? null),
    [searchParams, personas],
  );

  const [folderView, setFolderViewState] = useState<FolderView>(
    initialUrlState.folderView,
  );
  const [filters, setFiltersState] = useState<PersonaFilters>(
    initialUrlState.filters,
  );
  const [activePersonaId, setActivePersonaIdState] = useState<number | null>(
    initialUrlState.activePersonaId,
  );

  // Sync local state when the user navigates via browser Back/Forward.
  useEffect(() => {
    const parsed = parsePersonaLibrarySearchParams(
      searchParams,
      personas[0]?.id ?? null,
    );
    setFolderViewState(parsed.folderView);
    setFiltersState(parsed.filters);
    setActivePersonaIdState(parsed.activePersonaId);
  }, [searchParams, personas]);

  // Keep keyword/structured filters and folder selection when switching to
  // Research and back; the URL remains the canonical shareable representation.
  useEffect(() => {
    if (restoredInitialContextRef.current) return;
    restoredInitialContextRef.current = true;

    const current = parsePersonaLibrarySearchParams(searchParams, personas[0]?.id ?? null);
    const hasContext =
      hasActivePersonaFilters(current.filters) || current.folderView.type !== "all";
    if (hasContext) {
      const params = buildPersonaLibrarySearchParams(current);
      params.delete("persona");
      sessionStorage.setItem(PERSONA_FILTER_SESSION_KEY, params.toString());
      return;
    }

    const saved = sessionStorage.getItem(PERSONA_FILTER_SESSION_KEY);
    if (!saved) return;
    const savedParams = new URLSearchParams(saved);
    const restored = parsePersonaLibrarySearchParams(savedParams, personas[0]?.id ?? null);
    setFolderViewState(restored.folderView);
    setFiltersState(restored.filters);
    setActivePersonaIdState(restored.activePersonaId);
    router.replace(`${pathname}?${saved}`, { scroll: false });
  }, [pathname, personas, router, searchParams]);

  const syncUrl = useCallback(
    (nextState: {
      folderView: FolderView;
      filters: PersonaFilters;
      activePersonaId: number | null;
    }) => {
      const nextParams = buildPersonaLibrarySearchParams(nextState);
      const queryString = nextParams.toString();
      const currentQueryString = searchParams.toString();
      const hasContext =
        hasActivePersonaFilters(nextState.filters) ||
        nextState.folderView.type !== "all";
      if (hasContext) {
        const savedParams = new URLSearchParams(nextParams);
        savedParams.delete("persona");
        sessionStorage.setItem(PERSONA_FILTER_SESSION_KEY, savedParams.toString());
      } else {
        sessionStorage.removeItem(PERSONA_FILTER_SESSION_KEY);
      }

      if (queryString === currentQueryString) {
        return;
      }

      const nextHref = queryString ? `${pathname}?${queryString}` : pathname;
      router.replace(nextHref, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const handleFolderViewChange = useCallback(
    (nextFolderView: FolderView) => {
      setFolderViewState(nextFolderView);
      syncUrl({
        folderView: nextFolderView,
        filters,
        activePersonaId,
      });
    },
    [activePersonaId, filters, syncUrl],
  );

  const handleFiltersChange = useCallback(
    (nextFilters: PersonaFilters) => {
      setFiltersState(nextFilters);
      syncUrl({
        folderView,
        filters: nextFilters,
        activePersonaId,
      });
    },
    [activePersonaId, folderView, syncUrl],
  );

  const handleActivePersonaChange = useCallback(
    (nextPersonaId: number) => {
      setActivePersonaIdState(nextPersonaId);
      syncUrl({
        folderView,
        filters,
        activePersonaId: nextPersonaId,
      });
    },
    [filters, folderView, syncUrl],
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

  const activeFolderId =
    folderView.type === "folder" ? folderView.folderId : null;

  const emptyMessage =
    filteredPersonas.length === 0 && filters.keyword.trim()
      ? `No personas match “${filters.keyword.trim()}”. Search checks names, occupations, locations, backstories, and attributes. Clear the search or filters to see more.`
      : filteredPersonas.length === 0 && hasActivePersonaFilters(filters)
        ? "No personas match the active filters. Adjust a filter or reset all filters."
        : folderView.type === "folder"
      ? "No personas in this folder yet. Generate some above and choose this folder, or move personas here later."
      : folderView.type === "unfiled"
        ? "No unfiled personas. Everything is organized into folders."
        : folderViewEmptyMessage(folderView);

  return (
    <div className="space-y-6">
      <BulkPersonaGenerator
        folderTree={folderTree}
        defaultFolderId={activeFolderId}
        defaultOpen={personas.length === 0}
      />

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <aside className="custom-scrollbar flex w-full shrink-0 flex-col gap-4 lg:sticky lg:top-6 lg:w-80 lg:max-h-[calc(100dvh-8rem)] lg:self-start lg:overflow-y-auto">
          <PersonaFolderNav
            tree={folderTree}
            view={folderView}
            onViewChange={handleFolderViewChange}
            personaCounts={personaCounts}
          />
          <PersonaFilterBar
            layout="sidebar"
            personas={folderScopedPersonas}
            filters={filters}
            onFiltersChange={handleFiltersChange}
            filteredCount={filteredPersonas.length}
          />
        </aside>

        <div className="min-w-0 flex-1">
          <PersonaMasterDetail
            personas={filteredPersonas}
            activePersonaId={activePersonaId}
            onActivePersonaChange={handleActivePersonaChange}
            folderTree={folderTree}
            onPersonaMoved={() => router.refresh()}
            onPersonaDeleted={() => router.refresh()}
            onPersonaUpdated={() => router.refresh()}
            emptyMessage={emptyMessage}
            searchQuery={filters.keyword}
          />
        </div>
      </div>
    </div>
  );
}
