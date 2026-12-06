"use client";

import { PersonaFilterMultiSelect } from "@/components/PersonaFilterMultiSelect";
import {
  EMPTY_PERSONA_FILTERS,
  getPersonaFilterFieldLabel,
  getPersonaFilterOptions,
  hasActivePersonaFilters,
  type PersonaFilters,
} from "@/lib/persona-filters";
import type { PersonaWithAttributes } from "@/lib/types";

interface PersonaFilterBarProps {
  personas: PersonaWithAttributes[];
  filters: PersonaFilters;
  onFiltersChange: (filters: PersonaFilters) => void;
  filteredCount: number;
  /** Vertical stack for the library sidebar; default is the full-width bar above the list. */
  layout?: "bar" | "sidebar";
  /** When false, hides the keyword field (e.g. when search lives in a parent toolbar). */
  showKeyword?: boolean;
}

/**
 * Filter controls for narrowing personas by structured fields and free-text keywords.
 * Options are derived from the current persona set so empty columns stay hidden.
 */
export function PersonaFilterBar({
  personas,
  filters,
  onFiltersChange,
  filteredCount,
  layout = "bar",
  showKeyword = true,
}: PersonaFilterBarProps) {
  const isSidebar = layout === "sidebar";
  const filterOptions = getPersonaFilterOptions(personas);
  const structuredFields = Object.keys(filterOptions) as Array<
    keyof typeof filterOptions
  >;

  function updateFilter<Key extends keyof PersonaFilters>(
    key: Key,
    value: PersonaFilters[Key],
  ) {
    onFiltersChange({ ...filters, [key]: value });
  }

  const activeSummary: Array<{ key: keyof PersonaFilters; text: string }> = [];
  if (filters.keyword.trim()) {
    activeSummary.push({ key: "keyword", text: `Search: ${filters.keyword.trim()}` });
  }
  for (const field of [
    "gender",
    "location",
    "income_bracket",
    "occupation",
    "education",
    "marital_status",
    "tech_savviness",
  ] as const) {
    if (filters[field].length > 0) {
      activeSummary.push({
        key: field,
        text: `${getPersonaFilterFieldLabel(field)}: ${filters[field].join(", ")}`,
      });
    }
  }

  return (
    <div
      className={`rounded-2xl border border-stone-200 bg-stone-50 dark:border-stone-700 dark:bg-stone-800/50 ${
        isSidebar ? "p-3" : "p-4"
      }`}
    >
      <div
        className={
          isSidebar
            ? "flex flex-col gap-2"
            : "flex flex-wrap items-end justify-between gap-3"
        }
      >
        <div>
          <h3 className="text-sm font-medium text-stone-700 dark:text-stone-300">Filter personas</h3>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Showing {filteredCount} of {personas.length}
            {filters.keyword.trim() ? <> for “{filters.keyword.trim()}”</> : null}
          </p>
          {hasActivePersonaFilters(filters) ? (
            <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
              Filters are kept while you switch pages in this browser session.
            </p>
          ) : null}
        </div>
        {hasActivePersonaFilters(filters) ? (
          <button
            type="button"
            onClick={() => onFiltersChange(EMPTY_PERSONA_FILTERS)}
            className={`rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:border-stone-400 hover:bg-stone-100 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-300 dark:hover:border-stone-500 dark:hover:bg-stone-700 ${
              isSidebar ? "self-start" : ""
            }`}
          >
            Reset all
          </button>
        ) : null}
      </div>

      {activeSummary.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Active filters">
          <span className="text-xs font-medium text-stone-500 dark:text-stone-400">Active:</span>
          {activeSummary.map((item) => (
            <span key={item.key} className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs text-orange-900 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200">
              {item.text}
              <button
                type="button"
                aria-label={`Clear ${item.key === "keyword" ? "search" : getPersonaFilterFieldLabel(item.key)} filter`}
                onClick={() => {
                  if (item.key === "keyword") updateFilter("keyword", "");
                  else updateFilter(item.key, []);
                }}
                className="ml-1 rounded-full px-1 font-semibold hover:bg-orange-200 dark:hover:bg-orange-900"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}

      <div
        className={
          isSidebar
            ? "mt-3 flex flex-col gap-3"
            : "mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        }
      >
        {showKeyword ? (
          <label
            className={`block text-sm ${
              isSidebar ? "" : "sm:col-span-2 lg:col-span-3 xl:col-span-4"
            }`}
          >
            <span className="font-medium text-stone-700 dark:text-stone-300">Keywords</span>
            <input
              type="search"
              value={filters.keyword}
              onChange={(event) => updateFilter("keyword", event.target.value)}
              placeholder="Search name, backstory, attributes, tags..."
              className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
            />
          </label>
        ) : null}

        {structuredFields.map((field) => {
          const options = filterOptions[field];
          if (!options || options.length === 0) {
            return null;
          }

          return (
            <PersonaFilterMultiSelect
              key={field}
              label={getPersonaFilterFieldLabel(field)}
              options={options}
              selected={filters[field]}
              onChange={(selected) => updateFilter(field, selected)}
            />
          );
        })}
      </div>
    </div>
  );
}
