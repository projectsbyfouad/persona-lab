"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { PersonaFilterBar } from "@/components/PersonaFilterBar";
import { PersonaMasterDetail } from "@/components/PersonaMasterDetail";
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
 * Client-side persona browser with filtering and a master-detail layout.
 * Server page loads data; this component handles interactive narrowing.
 */
export function PersonaLibrary({ personas }: PersonaLibraryProps) {
  const router = useRouter();
  const [filters, setFilters] = useState<PersonaFilters>(EMPTY_PERSONA_FILTERS);
  const [activePersonaId, setActivePersonaId] = useState<number | null>(
    personas[0]?.id ?? null,
  );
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

      <PersonaMasterDetail
        personas={filteredPersonas}
        activePersonaId={activePersonaId}
        onActivePersonaChange={setActivePersonaId}
        onPersonaDeleted={() => router.refresh()}
        emptyMessage="No personas match your filters. Try different keywords or clear the filters."
      />
    </div>
  );
}
