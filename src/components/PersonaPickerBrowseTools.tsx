"use client";

import { IconAdjustments } from "@tabler/icons-react";
import { useState } from "react";

import { PersonaFilterBar } from "@/components/PersonaFilterBar";
import { PersonaTagNav } from "@/components/PersonaTagNav";
import type { PersonaTagCounts } from "@/lib/persona-tag-view";
import { hasActivePersonaFilters, type PersonaFilters } from "@/lib/persona-filters";
import type { PersonaTag, PersonaWithAttributes } from "@/lib/types";

function browseToolsActive(tagId: number | null, filters: PersonaFilters): boolean {
  return tagId != null || hasActivePersonaFilters(filters);
}

interface PersonaPickerBrowseToolsProps {
  /** Unique id for the collapsible region (`aria-controls`). */
  panelId: string;
  tags: PersonaTag[];
  selectedTagId: number | null;
  onTagChange: (tagId: number | null) => void;
  tagCounts: PersonaTagCounts;
  tagScopedPersonas: PersonaWithAttributes[];
  filters: PersonaFilters;
  onFiltersChange: (filters: PersonaFilters) => void;
  filteredCount: number;
}

/**
 * Compact persona-picker chrome: always-visible search plus a collapsible
 * tags/filters panel. Shared by new-session setup and add-personas flows.
 */
export function PersonaPickerBrowseTools({
  panelId,
  tags,
  selectedTagId,
  onTagChange,
  tagCounts,
  tagScopedPersonas,
  filters,
  onFiltersChange,
  filteredCount,
}: PersonaPickerBrowseToolsProps) {
  const browseActive = browseToolsActive(selectedTagId, filters);
  const [browseToolsOpen, setBrowseToolsOpen] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="min-w-0 flex-1 text-sm">
          <span className="sr-only">Search personas</span>
          <input
            type="search"
            value={filters.keyword}
            onChange={(event) =>
              onFiltersChange({ ...filters, keyword: event.target.value })
            }
            placeholder="Search personas by name, backstory, attributes, tags…"
            className="w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
          />
        </label>
        <button
          type="button"
          aria-expanded={browseToolsOpen}
          aria-controls={panelId}
          onClick={() => setBrowseToolsOpen((open) => !open)}
          className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border px-4 py-2.5 text-sm font-medium transition ${
            browseToolsOpen || browseActive
              ? "border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-700 dark:bg-orange-950/40 dark:text-orange-200"
              : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
          }`}
        >
          <IconAdjustments className="size-4" stroke={1.75} aria-hidden />
          {browseToolsOpen ? "Hide tags & filters" : "Tags & filters"}
          {browseActive && !browseToolsOpen ? (
            <span className="rounded-full bg-orange-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              On
            </span>
          ) : null}
        </button>
      </div>

      <div
        id={panelId}
        hidden={!browseToolsOpen}
        className={`grid gap-4 transition-opacity duration-200 ease-in-out lg:grid-cols-2 ${
          browseToolsOpen ? "opacity-100" : "opacity-0"
        }`}
      >
        <PersonaTagNav
          tags={tags}
          selectedTagId={selectedTagId}
          onSelect={onTagChange}
          counts={tagCounts}
        />
        <PersonaFilterBar
          layout="sidebar"
          showKeyword={false}
          personas={tagScopedPersonas}
          filters={filters}
          onFiltersChange={onFiltersChange}
          filteredCount={filteredCount}
        />
      </div>
    </div>
  );
}
