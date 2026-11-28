"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { PersonaDeleteButton } from "@/components/PersonaDeleteButton";
import { PersonaDetailContent } from "@/components/PersonaDetailContent";
import { PersonaEditForm } from "@/components/PersonaEditForm";
import { PersonaMoveFolderControl } from "@/components/PersonaMoveFolderControl";
import type { PersonaFolderTreeNode, PersonaWithAttributes } from "@/lib/types";
import { formatPersonaField } from "@/lib/persona-format";
import { HighlightedText } from "@/components/HighlightedText";

interface PersonaMasterDetailProps {
  personas: PersonaWithAttributes[];
  activePersonaId: number | null;
  onActivePersonaChange: (personaId: number) => void;
  /** When provided, shows checkboxes for multi-select flows such as study creation. */
  selectedIds?: number[];
  onToggleSelect?: (personaId: number) => void;
  /** When provided, shows a delete action for the active persona (personas library). */
  onPersonaDeleted?: () => void;
  /** Enables profile editing in the persona library. */
  onPersonaUpdated?: () => void;
  /** When provided with folderTree, shows move-to-folder for the active persona. */
  folderTree?: PersonaFolderTreeNode[];
  onPersonaMoved?: () => void;
  emptyMessage?: string;
  searchQuery?: string;
}

/** Secondary lines shown under each persona name in the master list. */
function getPersonaListLines(persona: PersonaWithAttributes): string[] {
  return [
    persona.occupation,
    formatPersonaField("location", persona.location),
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
  onPersonaUpdated,
  folderTree,
  onPersonaMoved,
  emptyMessage = "No personas match your filters.",
  searchQuery = "",
}: PersonaMasterDetailProps) {
  const [isDetailOpen, setIsDetailOpen] = useState(true);
  const [isEditingPersona, setIsEditingPersona] = useState(false);
  const dialogRef = useRef<HTMLElement>(null);
  const restoreFocusRef = useRef<HTMLButtonElement | null>(null);
  const firstPersonaButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasDialogOpenRef = useRef(true);
  const dialogTitleId = useId();
  const dialogId = useId();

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

  useEffect(() => {
    setIsEditingPersona(false);
  }, [activePersonaId]);

  useEffect(() => {
    if (isDetailOpen && !wasDialogOpenRef.current) {
      dialogRef.current?.focus();
    }
    wasDialogOpenRef.current = isDetailOpen;
  }, [isDetailOpen]);

  useEffect(() => {
    if (!isDetailOpen) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setIsDetailOpen(false);
      (restoreFocusRef.current ?? firstPersonaButtonRef.current)?.focus();
    }
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isDetailOpen]);

  if (personas.length === 0) {
    return (
      <p className="rounded-2xl border border-stone-200 bg-white px-5 py-4 text-sm text-stone-600 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400">
        {emptyMessage}
      </p>
    );
  }

  const selectionEnabled = selectedIds != null && onToggleSelect != null;

  return (
    <div className="flex min-h-[34rem] flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900 lg:min-h-[42rem] lg:max-h-[calc(100dvh-7rem)] lg:flex-row lg:items-stretch">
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
                    ref={index === 0 ? firstPersonaButtonRef : undefined}
                    type="button"
                    aria-label={`View details for ${persona.name}`}
                    aria-controls={isDetailOpen ? dialogId : undefined}
                    aria-expanded={isDetailOpen && isActive}
                      onClick={(event) => {
                        restoreFocusRef.current = event.currentTarget;
                        onActivePersonaChange(persona.id);
                        setIsEditingPersona(false);
                        setIsDetailOpen(true);
                        if (isDetailOpen) dialogRef.current?.focus();
                      }}
                     className="min-w-0 flex-1 text-left"
                   >
                     <span className="flex items-center gap-2.5">
                       <span
                         aria-hidden
                         className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${getAvatarColorClass(persona.id)}`}
                       >
                         {getPersonaInitials(persona.name)}
                       </span>
                       <span className="min-w-0 truncate font-medium text-stone-900 dark:text-stone-100">
                         <HighlightedText query={searchQuery}>{persona.name}</HighlightedText>
                       </span>
                     </span>
                     {listLines.map((line) => (
                       <span key={line} className="mt-1 block text-sm text-stone-500 dark:text-stone-400">
                         <HighlightedText query={searchQuery}>{line}</HighlightedText>
                       </span>
                     ))}
                     {persona.attributes.length > 0 ? (
                       <span className="mt-2 flex flex-wrap gap-1">
                         {persona.attributes.slice(0, 3).map((attr) => (
                           <span
                             key={attr.id ?? `${attr.category}-${attr.attribute}`}
                             className="inline-block rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300"
                           >
                             {attr.attribute}
                           </span>
                         ))}
                       </span>
                     ) : null}
                     {searchQuery.trim() ? (
                       <span className="mt-1 block text-xs text-amber-800 dark:text-amber-300">
                         Matched in: {getMatchSources(persona, searchQuery).join(", ") || "profile"}
                       </span>
                     ) : null}
                   </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {activePersona && isDetailOpen ? (
          <section
            ref={dialogRef}
            id={dialogId}
            role="dialog"
            aria-modal="false"
            aria-labelledby={dialogTitleId}
            tabIndex={-1}
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-6 py-3.5 dark:border-stone-700 dark:bg-stone-900">
              <p className="min-w-0 truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                {activePersona.name}
              </p>
              <button
                type="button"
                onClick={() => {
                  setIsDetailOpen(false);
                  (restoreFocusRef.current ?? firstPersonaButtonRef.current)?.focus();
                }}
                aria-label={`Close ${activePersona.name} details`}
                className="shrink-0 rounded-full border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-600 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                Close details
              </button>
            </div>
            <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-6">
              {isEditingPersona ? (
                <PersonaEditForm
                  key={activePersona.id}
                  persona={activePersona}
                  headingId={dialogTitleId}
                  onCancel={() => setIsEditingPersona(false)}
                  onSaved={() => {
                    setIsEditingPersona(false);
                    onPersonaUpdated?.();
                  }}
                />
              ) : (
                <>
                  <PersonaDetailContent
                    persona={activePersona}
                    searchQuery={searchQuery}
                    headingId={dialogTitleId}
                  />
                  {onPersonaUpdated ? (
                    <button
                      type="button"
                      onClick={() => setIsEditingPersona(true)}
                      className="mt-5 rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-600 dark:text-stone-300 dark:hover:bg-stone-800"
                    >
                      Edit persona
                    </button>
                  ) : null}
                </>
              )}
            </div>

            {selectionEnabled ? (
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

            {!isEditingPersona && folderTree && onPersonaMoved ? (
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

            {!isEditingPersona && onPersonaDeleted ? (
              <div className="border-t border-stone-200 px-6 py-4 dark:border-stone-700">
                <PersonaDeleteButton
                  personaId={activePersona.id}
                  personaName={activePersona.name}
                  onDeleted={onPersonaDeleted}
                />
              </div>
            ) : null}
          </section>
        ) : (
          <p className="p-6 text-sm text-stone-600 dark:text-stone-400">
            Persona details are closed. Choose a persona to open its details.
          </p>
        )}
      </div>
    </div>
  );
}

function getMatchSources(persona: PersonaWithAttributes, query: string): string[] {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const fields: Array<[string, string | null]> = [
    ["name", persona.name],
    ["occupation", persona.occupation],
    ["location", persona.location],
    ["backstory", persona.backstory],
    ["attributes", persona.attributes.map((attribute) => attribute.attribute).join(" ")],
  ];
  return fields
    .filter(([, value]) => value && terms.some((term) => value.toLowerCase().includes(term)))
    .map(([label]) => label);
}

const AVATAR_COLOR_CLASSES = [
  "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200",
  "bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200",
  "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200",
  "bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200",
  "bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200",
  "bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-200",
  "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200",
  "bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-200",
];

function getAvatarColorClass(personaId: number): string {
  return AVATAR_COLOR_CLASSES[Math.abs(personaId) % AVATAR_COLOR_CLASSES.length]!;
}

function getPersonaInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[words.length - 1]![0] ?? ""}`.toUpperCase();
}
