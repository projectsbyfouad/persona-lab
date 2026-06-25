"use client";

import { useMemo, useState } from "react";

import { PersonaCard } from "@/components/PersonaCard";
import { PersonaFilterBar } from "@/components/PersonaFilterBar";
import {
  EMPTY_PERSONA_FILTERS,
  filterPersonas,
  type PersonaFilters,
} from "@/lib/persona-filters";
import type { PersonaWithAttributes } from "@/lib/types";

interface PersonaLibraryProps {
  personas: PersonaWithAttributes[];
}

/**
 * Client-side persona grid with filtering for the browse library page.
 * Server page loads data; this component handles interactive narrowing.
 */
export function PersonaLibrary({ personas }: PersonaLibraryProps) {
  const [filters, setFilters] = useState<PersonaFilters>(EMPTY_PERSONA_FILTERS);
  const filteredPersonas = useMemo(
    () => filterPersonas(personas, filters),
    [personas, filters],
  );

  return (
    <div className="space-y-4">
      <PersonaFilterBar
        personas={personas}
        filters={filters}
        onFiltersChange={setFilters}
        filteredCount={filteredPersonas.length}
      />

      {filteredPersonas.length === 0 ? (
        <p className="rounded-2xl border border-stone-200 bg-white px-5 py-4 text-sm text-stone-600">
          No personas match your filters. Try different keywords or clear the filters.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredPersonas.map((persona) => (
            <PersonaCard key={persona.id} persona={persona} />
          ))}
        </div>
      )}
    </div>
  );
}
