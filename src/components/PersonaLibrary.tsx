"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { BulkPersonaGenerator } from "@/components/BulkPersonaGenerator";
import { PersonaFilterBar } from "@/components/PersonaFilterBar";
import { PersonaMasterDetail } from "@/components/PersonaMasterDetail";
import { PersonaTagNav } from "@/components/PersonaTagNav";
import {
  hasActivePersonaFilters,
  filterPersonas,
  type PersonaFilters,
} from "@/lib/persona-filters";
import { buildPersonaTagCounts, filterByTag } from "@/lib/persona-tag-view";
import {
  buildPersonaLibrarySearchParams,
  parsePersonaLibrarySearchParams,
} from "@/lib/persona-url-state";
import type { PersonaTag, PersonaWithAttributes } from "@/lib/types";

const PERSONA_FILTER_SESSION_KEY = "persona-library-context";

interface PersonaLibraryProps {
  personas: PersonaWithAttributes[];
  initialTags: PersonaTag[];
}

/**
 * Browse, filter, tag, and generate personas in the library.
 *
 * Why: Researchers need reusable labels that work across cohorts without
 * imposing a one-folder-per-persona hierarchy. How: Keeps tag assignment local
 * and manual, and synchronizes the selected tag and filters with the URL.
 */
export function PersonaLibrary({ personas: initialPersonas, initialTags }: PersonaLibraryProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const restoredInitialContextRef = useRef(false);
  const [personas, setPersonas] = useState(initialPersonas);
  const [tags, setTags] = useState(initialTags);

  useEffect(() => setPersonas(initialPersonas), [initialPersonas]);
  useEffect(() => setTags(initialTags), [initialTags]);

  const initialUrlState = useMemo(
    () => parsePersonaLibrarySearchParams(searchParams, personas[0]?.id ?? null),
    [searchParams, personas],
  );
  const [tagId, setTagIdState] = useState<number | null>(initialUrlState.tagId);
  const [filters, setFiltersState] = useState<PersonaFilters>(initialUrlState.filters);
  const [activePersonaId, setActivePersonaIdState] = useState<number | null>(
    initialUrlState.activePersonaId,
  );

  useEffect(() => {
    const parsed = parsePersonaLibrarySearchParams(searchParams, personas[0]?.id ?? null);
    setTagIdState(parsed.tagId);
    setFiltersState(parsed.filters);
    setActivePersonaIdState(parsed.activePersonaId);
  }, [searchParams, personas]);

  // Restore filters and tag context when returning from a research session.
  useEffect(() => {
    if (restoredInitialContextRef.current) return;
    restoredInitialContextRef.current = true;

    const current = parsePersonaLibrarySearchParams(searchParams, personas[0]?.id ?? null);
    const hasContext = hasActivePersonaFilters(current.filters) || current.tagId != null;
    if (hasContext) {
      const params = buildPersonaLibrarySearchParams(current);
      params.delete("persona");
      sessionStorage.setItem(PERSONA_FILTER_SESSION_KEY, params.toString());
      return;
    }

    const saved = sessionStorage.getItem(PERSONA_FILTER_SESSION_KEY);
    if (!saved) return;
    const restored = parsePersonaLibrarySearchParams(
      new URLSearchParams(saved),
      personas[0]?.id ?? null,
    );
    setTagIdState(restored.tagId);
    setFiltersState(restored.filters);
    setActivePersonaIdState(restored.activePersonaId);
    router.replace(`${pathname}?${saved}`, { scroll: false });
  }, [pathname, personas, router, searchParams]);

  const syncUrl = useCallback(
    (nextState: {
      tagId: number | null;
      filters: PersonaFilters;
      activePersonaId: number | null;
    }) => {
      const nextParams = buildPersonaLibrarySearchParams(nextState);
      const queryString = nextParams.toString();
      const hasContext = hasActivePersonaFilters(nextState.filters) || nextState.tagId != null;
      if (hasContext) {
        const savedParams = new URLSearchParams(nextParams);
        savedParams.delete("persona");
        sessionStorage.setItem(PERSONA_FILTER_SESSION_KEY, savedParams.toString());
      } else {
        sessionStorage.removeItem(PERSONA_FILTER_SESSION_KEY);
      }

      if (queryString !== searchParams.toString()) {
        router.replace(queryString ? `${pathname}?${queryString}` : pathname, { scroll: false });
      }
    },
    [pathname, router, searchParams],
  );

  const handleTagChange = useCallback(
    (nextTagId: number | null) => {
      setTagIdState(nextTagId);
      syncUrl({ tagId: nextTagId, filters, activePersonaId });
    },
    [activePersonaId, filters, syncUrl],
  );
  const handleFiltersChange = useCallback(
    (nextFilters: PersonaFilters) => {
      setFiltersState(nextFilters);
      syncUrl({ tagId, filters: nextFilters, activePersonaId });
    },
    [activePersonaId, syncUrl, tagId],
  );
  const handleActivePersonaChange = useCallback(
    (nextPersonaId: number) => {
      setActivePersonaIdState(nextPersonaId);
      syncUrl({ tagId, filters, activePersonaId: nextPersonaId });
    },
    [filters, syncUrl, tagId],
  );

  const tagScopedPersonas = useMemo(() => filterByTag(personas, tagId), [personas, tagId]);
  const filteredPersonas = useMemo(
    () => filterPersonas(tagScopedPersonas, filters),
    [filters, tagScopedPersonas],
  );
  const tagCounts = useMemo(() => buildPersonaTagCounts(personas), [personas]);

  const emptyMessage =
    filteredPersonas.length === 0 && filters.keyword.trim()
      ? `No personas match “${filters.keyword.trim()}”. Search checks names, occupations, locations, backstories, attributes, and tags. Clear the search or filters to see more.`
      : filteredPersonas.length === 0 && hasActivePersonaFilters(filters)
        ? "No personas match the active filters. Adjust a filter or reset all filters."
        : tagId != null
          ? `No personas have the “${tags.find((tag) => tag.id === tagId)?.name ?? "selected"}” tag yet.`
          : "No personas match your filters.";

  const handleTagCreated = useCallback((tag: PersonaTag) => {
    setTags((current) =>
      current.some((existing) => existing.id === tag.id)
        ? current
        : [...current, tag].sort((a, b) => a.name.localeCompare(b.name)),
    );
  }, []);

  const handlePersonaTagsUpdated = useCallback(
    (personaId: number, nextTags: PersonaTag[]) => {
      setPersonas((current) =>
        current.map((persona) =>
          persona.id === personaId ? { ...persona, tags: nextTags } : persona,
        ),
      );
      router.refresh();
    },
    [router],
  );

  return (
    <div className="space-y-6">
      <BulkPersonaGenerator
        tags={tags}
        personas={personas}
        onTagCreated={handleTagCreated}
        defaultOpen={personas.length === 0}
      />

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <aside className="custom-scrollbar flex w-full shrink-0 flex-col gap-4 lg:sticky lg:top-6 lg:w-80 lg:max-h-[calc(100dvh-8rem)] lg:self-start lg:overflow-y-auto">
          <PersonaTagNav
            tags={tags}
            selectedTagId={tagId}
            counts={tagCounts}
            onSelect={handleTagChange}
          />
          <PersonaFilterBar
            layout="sidebar"
            personas={tagScopedPersonas}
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
            tags={tags}
            onTagCreated={handleTagCreated}
            onPersonaTagsUpdated={handlePersonaTagsUpdated}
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
