"use client";

import { useEffect, useMemo } from "react";

import { PersonaDeleteButton } from "@/components/PersonaDeleteButton";
import { PersonaDetailContent } from "@/components/PersonaDetailContent";
import { PersonaMoveFolderControl } from "@/components/PersonaMoveFolderControl";
import type { PersonaFolderTreeNode, PersonaWithAttributes } from "@/lib/types";

interface PersonaMasterDetailProps {
  personas: PersonaWithAttributes[];
  activePersonaId: number | null;
  onActivePersonaChange: (personaId: number) => void;
  /** When provided, shows checkboxes for multi-select flows such as study creation. */
  selectedIds?: number[];
  onToggleSelect?: (personaId: number) => void;
  /** When provided, shows a delete action for the active persona (personas library). */
  onPersonaDeleted?: () => void;
  /** When provided with folderTree, shows move-to-folder for the active persona. */
  folderTree?: PersonaFolderTreeNode[];
  onPersonaMoved?: () => void;
  emptyMessage?: string;
}

/** Secondary lines shown under each persona name in the master list. */
function getPersonaListLines(persona: PersonaWithAttributes): string[] {
  return [
    persona.occupation,
    persona.location,
    persona.age != null ? `Age ${persona.age}` : null,
  ].filter((line): line is string => Boolean(line));
}

/**
 * Master-detail layout for browsing personas: scrollable list on the left,
 * full profile on the right. Replaces modal pop-ups for library and selection UIs.
 */
export function PersonaMasterDetail({
  personas,
  activePersonaId,
  onActivePersonaChange,
  selectedIds,
  onToggleSelect,
  onPersonaDeleted,
  folderTree,
  onPersonaMoved,
  emptyMessage = "No personas match your filters.",
}: PersonaMasterDetailProps) {
  const activePersona = useMemo(
    () => personas.find((persona) => persona.id === activePersonaId) ?? null,
    [personas, activePersonaId],
  );

  // Keep a visible profile when filters shrink the list or on first load.
  useEffect(() => {
    if (personas.length === 0) {
      return;
    }

    const activeStillVisible = personas.some((persona) => persona.id === activePersonaId);
    if (!activeStillVisible) {
      onActivePersonaChange(personas[0].id);
    }
  }, [personas, activePersonaId, onActivePersonaChange]);

  if (personas.length === 0) {
    return (
      <p className="rounded-2xl border border-stone-200 bg-white px-5 py-4 text-sm text-stone-600 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400">
        {emptyMessage}
      </p>
    );
  }

  const selectionEnabled = selectedIds != null && onToggleSelect != null;

  return (
    <div className="flex min-h-[24rem] flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900 lg:max-h-[min(48rem,calc(100dvh-10rem))] lg:flex-row lg:items-stretch">
      <div className="flex max-h-64 min-h-0 flex-col overflow-hidden border-b border-stone-200 dark:border-stone-700 lg:max-h-none lg:w-80 lg:shrink-0 lg:border-b-0 lg:border-r">
        <ul className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {personas.map((persona, index) => {
            const isActive = persona.id === activePersonaId;
            const isSelected = selectedIds?.includes(persona.id) ?? false;
            const listLines = getPersonaListLines(persona);

            return (
              <li key={persona.id}>
                <div
                  className={`flex items-start gap-3 px-4 py-3 transition ${
                    isActive ? "bg-sky-50 dark:bg-sky-950" : "hover:bg-stone-50 dark:hover:bg-stone-800"
                  } ${index > 0 ? "border-t border-stone-200 dark:border-stone-700" : ""}`}
                >
                  {selectionEnabled ? (
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleSelect(persona.id)}
                      onClick={(event) => event.stopPropagation()}
                      aria-label={`Select ${persona.name}`}
                      className="mt-1 size-4 shrink-0 accent-amber-600"
                    />
                  ) : null}

                  <button
                    type="button"
                    onClick={() => onActivePersonaChange(persona.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block font-medium text-stone-900 dark:text-stone-100">{persona.name}</span>
                    {listLines.map((line) => (
                      <span key={line} className="block text-sm text-stone-500 dark:text-stone-400">
                        {line}
                      </span>
                    ))}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-6">
          {activePersona ? (
            <PersonaDetailContent persona={activePersona} />
          ) : (
            <p className="text-sm text-stone-500 dark:text-stone-400">Select a persona to view their profile.</p>
          )}
        </div>

        {selectionEnabled && activePersona ? (
          <div className="border-t border-stone-200 px-6 py-4 dark:border-stone-700">
            <button
              type="button"
              onClick={() => onToggleSelect(activePersona.id)}
              className={`rounded-full px-5 py-2.5 text-sm font-medium transition ${
                selectedIds.includes(activePersona.id)
                  ? "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200 dark:hover:bg-amber-900"
                  : "bg-stone-900 text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
              }`}
            >
              {selectedIds.includes(activePersona.id)
                ? "Deselect persona"
                : "Select persona"}
            </button>
          </div>
        ) : null}

        {folderTree && onPersonaMoved && activePersona ? (
          <div className="border-t border-stone-200 px-6 py-4 dark:border-stone-700">
            <h4 className="mb-3 text-sm font-medium text-stone-700 dark:text-stone-300">
              Move to folder
            </h4>
            <PersonaMoveFolderControl
              personaId={activePersona.id}
              personaName={activePersona.name}
              currentFolderId={activePersona.folder_id}
              folderTree={folderTree}
              onMoved={onPersonaMoved}
            />
          </div>
        ) : null}

        {onPersonaDeleted && activePersona ? (
          <div className="border-t border-stone-200 px-6 py-4 dark:border-stone-700">
            <PersonaDeleteButton
              personaId={activePersona.id}
              personaName={activePersona.name}
              onDeleted={onPersonaDeleted}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
