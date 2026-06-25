"use client";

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
}

const selectClassName =
  "mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900";

/**
 * Filter controls for narrowing personas by structured fields and free-text keywords.
 * Options are derived from the current persona set so empty columns stay hidden.
 */
export function PersonaFilterBar({
  personas,
  filters,
  onFiltersChange,
  filteredCount,
}: PersonaFilterBarProps) {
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

  return (
    <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-stone-700">Filter personas</h3>
          <p className="mt-1 text-sm text-stone-500">
            Showing {filteredCount} of {personas.length}
          </p>
        </div>
        {hasActivePersonaFilters(filters) ? (
          <button
            type="button"
            onClick={() => onFiltersChange(EMPTY_PERSONA_FILTERS)}
            className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:border-stone-400 hover:bg-stone-100"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <label className="block text-sm sm:col-span-2 lg:col-span-3 xl:col-span-4">
          <span className="font-medium text-stone-700">Keywords</span>
          <input
            type="search"
            value={filters.keyword}
            onChange={(event) => updateFilter("keyword", event.target.value)}
            placeholder="Search name, backstory, attributes..."
            className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm text-stone-900"
          />
        </label>

        {structuredFields.map((field) => {
          const options = filterOptions[field];
          if (!options || options.length === 0) {
            return null;
          }

          return (
            <label key={field} className="block text-sm">
              <span className="font-medium text-stone-700">
                {getPersonaFilterFieldLabel(field)}
              </span>
              <select
                value={filters[field]}
                onChange={(event) => updateFilter(field, event.target.value)}
                className={selectClassName}
              >
                <option value="">All</option>
                {options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
    </div>
  );
}
