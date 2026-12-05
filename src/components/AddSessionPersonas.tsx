"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { PersonaMasterDetail } from "@/components/PersonaMasterDetail";
import { PersonaPickerBrowseTools } from "@/components/PersonaPickerBrowseTools";
import {
  buildPersonaCounts,
  filterByFolderView,
  type FolderView,
} from "@/lib/persona-folder-view";
import {
  EMPTY_PERSONA_FILTERS,
  filterPersonas,
  type PersonaFilters,
} from "@/lib/persona-filters";
import type { PersonaFolderTreeNode, PersonaWithAttributes } from "@/lib/types";

interface AddSessionPersonasProps {
  sessionId: number;
  allPersonas: PersonaWithAttributes[];
  existingPersonaIds: number[];
  folderTree: PersonaFolderTreeNode[];
}

/**
 * Add more personas to an existing research session.
 *
 * Why: Studies evolve — researchers may want additional perspectives mid-session.
 * How: Filters out already-linked personas, POSTs selected ids, then refreshes
 * the page so ResearchChat picks up the new tabs.
 */
export function AddSessionPersonas({
  sessionId,
  allPersonas,
  existingPersonaIds,
  folderTree,
}: AddSessionPersonasProps) {
  const router = useRouter();
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folderView, setFolderView] = useState<FolderView>({ type: "all" });
  const [filters, setFilters] = useState<PersonaFilters>(EMPTY_PERSONA_FILTERS);

  const availablePersonas = useMemo(
    () => allPersonas.filter((persona) => !existingPersonaIds.includes(persona.id)),
    [allPersonas, existingPersonaIds],
  );

  const personaCounts = useMemo(
    () => buildPersonaCounts(availablePersonas),
    [availablePersonas],
  );

  const folderScopedPersonas = useMemo(
    () => filterByFolderView(availablePersonas, folderView),
    [availablePersonas, folderView],
  );

  const filteredPersonas = useMemo(
    () => filterPersonas(folderScopedPersonas, filters),
    [folderScopedPersonas, filters],
  );

  const selectedPersonas = useMemo(() => {
    const byId = new Map(availablePersonas.map((persona) => [persona.id, persona]));
    return selectedIds
      .map((id) => byId.get(id))
      .filter((persona): persona is PersonaWithAttributes => persona != null);
  }, [availablePersonas, selectedIds]);

  const [activePersonaId, setActivePersonaId] = useState<number | null>(
    availablePersonas[0]?.id ?? null,
  );

  function togglePersona(personaId: number) {
    setSelectedIds((current) =>
      current.includes(personaId)
        ? current.filter((id) => id !== personaId)
        : [...current, personaId],
    );
  }

  async function handleAdd() {
    if (selectedIds.length === 0 || isAdding) {
      return;
    }

    setIsAdding(true);
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}/personas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personaIds: selectedIds }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to add personas");
      }

      setSelectedIds([]);
      setIsExpanded(false);
      router.refresh();
    } catch (addError) {
      setError(
        addError instanceof Error ? addError.message : "Something went wrong",
      );
    } finally {
      setIsAdding(false);
    }
  }

  if (availablePersonas.length === 0) {
    return null;
  }

  const structuredFiltersActive =
    filters.gender.length > 0 ||
    filters.location.length > 0 ||
    filters.income_bracket.length > 0 ||
    filters.occupation.length > 0 ||
    filters.education.length > 0 ||
    filters.marital_status.length > 0 ||
    filters.tech_savviness.length > 0;

  const emptyMessage =
    filteredPersonas.length === 0 && filters.keyword.trim()
      ? `No available personas match “${filters.keyword.trim()}”. Clear the search or adjust filters.`
      : filteredPersonas.length === 0 && structuredFiltersActive
        ? "No available personas match the active filters."
        : folderView.type === "folder"
          ? "No available personas in this folder."
          : folderView.type === "unfiled"
            ? "No available unfiled personas."
            : "No available personas match your filters.";

  return (
    <div className="mb-6 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-700 dark:bg-stone-900">
      {!isExpanded ? (
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          className="inline-flex items-center rounded-full border border-stone-300 bg-stone-50 px-4 py-2 text-sm font-medium text-stone-800 transition hover:bg-stone-100 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700"
        >
          + Add personas to this session
        </button>
      ) : (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Add personas
              </h2>
              <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
                Select additional personas to include in this study.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsExpanded(false);
                setSelectedIds([]);
                setError(null);
              }}
              className="text-sm text-stone-500 transition hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200"
            >
              Cancel
            </button>
          </div>

          <fieldset className="mt-4">
            <legend className="text-sm font-medium text-stone-700 dark:text-stone-300">
              Available personas ({selectedIds.length} selected
              {filteredPersonas.length !== availablePersonas.length
                ? ` · ${filteredPersonas.length} shown`
                : ""}
              )
            </legend>

            {selectedPersonas.length > 0 ? (
              <div
                aria-label="Selected personas"
                className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-orange-200 bg-orange-50/50 px-3 py-2.5 dark:border-orange-800/70 dark:bg-orange-950/30"
              >
                <span className="text-xs font-medium text-orange-900 dark:text-orange-200">
                  Selected:
                </span>
                {selectedPersonas.map((persona) => (
                  <span
                    key={persona.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-orange-300 bg-white pl-3 pr-1.5 py-1 text-xs font-medium text-stone-800 dark:border-orange-700 dark:bg-stone-900 dark:text-stone-200"
                  >
                    <button
                      type="button"
                      onClick={() => setActivePersonaId(persona.id)}
                      className="hover:underline"
                    >
                      {persona.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePersona(persona.id)}
                      aria-label={`Remove ${persona.name} from selection`}
                      className="inline-flex size-4 items-center justify-center rounded-full text-stone-500 transition hover:bg-orange-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-orange-900 dark:hover:text-stone-100"
                    >
                      ×
                    </button>
                  </span>
                ))}
                {selectedPersonas.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="ml-auto text-xs font-medium text-orange-800 transition hover:underline dark:text-orange-300"
                  >
                    Clear all
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="mt-3 space-y-3">
              <PersonaPickerBrowseTools
                panelId="add-session-personas-browse-tools"
                folderTree={folderTree}
                folderView={folderView}
                onFolderViewChange={setFolderView}
                personaCounts={personaCounts}
                folderScopedPersonas={folderScopedPersonas}
                filters={filters}
                onFiltersChange={setFilters}
                filteredCount={filteredPersonas.length}
              />

              <PersonaMasterDetail
                personas={filteredPersonas}
                activePersonaId={activePersonaId}
                onActivePersonaChange={setActivePersonaId}
                selectedIds={selectedIds}
                onToggleSelect={togglePersona}
                emptyMessage={emptyMessage}
                searchQuery={filters.keyword}
                initialDetailOpen={false}
                compact
              />
            </div>
          </fieldset>

          {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

          <button
            type="button"
            onClick={() => void handleAdd()}
            disabled={selectedIds.length === 0 || isAdding}
            className="mt-4 rounded-full bg-stone-900 px-5 py-2 text-sm font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 dark:disabled:bg-stone-600"
          >
            {isAdding
              ? "Adding personas..."
              : `Add ${selectedIds.length || ""} persona${selectedIds.length === 1 ? "" : "s"}`}
          </button>
        </div>
      )}
    </div>
  );
}
