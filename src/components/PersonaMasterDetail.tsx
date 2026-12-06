"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { PersonaDeleteButton } from "@/components/PersonaDeleteButton";
import { PersonaDetailContent } from "@/components/PersonaDetailContent";
import { PersonaEditForm } from "@/components/PersonaEditForm";
import { PersonaTagPicker } from "@/components/PersonaTagPicker";
import type { PersonaTag, PersonaWithAttributes } from "@/lib/types";
import { formatPersonaField } from "@/lib/persona-format";
import { HighlightedText } from "@/components/HighlightedText";
import { PersonaAvatar } from "@/components/PersonaAvatar";
import { useToast } from "@/components/ToastProvider";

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
  /** When provided with tags, shows manual tag assignment for the active persona. */
  tags?: PersonaTag[];
  onPersonaTagsUpdated?: (personaId: number, tags: PersonaTag[]) => void;
  onTagCreated?: (tag: PersonaTag) => void;
  emptyMessage?: string;
  searchQuery?: string;
  /** Selection UIs start with the list only; the library opens details by default. */
  initialDetailOpen?: boolean;
  /** Shorter master-detail height for embedded pickers (session setup, add personas). */
  compact?: boolean;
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
  tags,
  onPersonaTagsUpdated,
  onTagCreated,
  emptyMessage = "No personas match your filters.",
  searchQuery = "",
  initialDetailOpen = true,
  compact = false,
}: PersonaMasterDetailProps) {
  const { showToast } = useToast();
  const [isDetailOpen, setIsDetailOpen] = useState(initialDetailOpen);
  const [isEditingPersona, setIsEditingPersona] = useState(false);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>(
    () => personas.find((persona) => persona.id === activePersonaId)?.tags.map((tag) => tag.id) ?? [],
  );
  const tagSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const tagSaveRevisionRef = useRef(0);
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

  useEffect(() => {
    tagSaveRevisionRef.current += 1;
    setSelectedTagIds(activePersona?.tags.map((tag) => tag.id) ?? []);
  }, [activePersona]);

  function updatePersonaTags(nextTagIds: number[]) {
    if (!activePersona || !onPersonaTagsUpdated) return;
    setSelectedTagIds(nextTagIds);
    const personaId = activePersona.id;
    const personaName = activePersona.name;
    const revision = ++tagSaveRevisionRef.current;

    // Serialize quick successive checkbox changes so every request can't race
    // and overwrite a newer complete tag set with an older one.
    tagSaveQueueRef.current = tagSaveQueueRef.current.then(async () => {
      try {
        const response = await fetch(`/api/personas/${personaId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tagIds: nextTagIds }),
        });
        const data = (await response.json()) as {
          persona?: PersonaWithAttributes;
          error?: string;
        };
        if (!response.ok || !data.persona) {
          throw new Error(data.error ?? "Failed to update persona tags");
        }
        if (revision === tagSaveRevisionRef.current) {
          onPersonaTagsUpdated(personaId, data.persona.tags);
          showToast(`Updated tags for ${personaName}.`, "success");
        }
      } catch (error) {
        if (revision === tagSaveRevisionRef.current) {
          setSelectedTagIds(activePersona.tags.map((tag) => tag.id));
          showToast(
            error instanceof Error ? error.message : "Failed to update persona tags",
            "error",
          );
        }
      }
    });
  }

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
    <div
      className={`flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900 lg:flex-row lg:items-stretch ${
        compact
          ? "min-h-[28rem] lg:min-h-[32rem] lg:max-h-[calc(100dvh-12rem)]"
          : "min-h-[34rem] lg:min-h-[42rem] lg:max-h-[calc(100dvh-7rem)]"
      }`}
    >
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
                    isActive ? "bg-orange-50 dark:bg-orange-950/40" : "hover:bg-stone-50 dark:hover:bg-stone-800"
                  } ${index > 0 ? "border-t border-stone-200 dark:border-stone-700" : ""}`}
                >
                  {selectionEnabled ? (
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleSelect(persona.id)}
                      onClick={(event) => event.stopPropagation()}
                      aria-label={`Select ${persona.name}`}
                      className="mt-1 size-4 shrink-0 accent-orange-600"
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
                       <PersonaAvatar personaId={persona.id} name={persona.name} />
                       <span className="min-w-0 truncate font-medium text-stone-900 dark:text-stone-100">
                         <HighlightedText query={searchQuery}>{persona.name}</HighlightedText>
                       </span>
                     </span>
                     {listLines.map((line) => (
                       <span key={line} className="mt-1 block text-sm text-stone-500 dark:text-stone-400">
                         <HighlightedText query={searchQuery}>{line}</HighlightedText>
                       </span>
                     ))}
                     {persona.tags.length > 0 ? (
                       <span className="mt-2 flex flex-wrap gap-1">
                         {persona.tags.map((tag) => (
                           <span
                             key={tag.id}
                             className="inline-block rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-300"
                           >
                             {tag.name}
                           </span>
                         ))}
                       </span>
                     ) : null}
                     {searchQuery.trim() ? (
                       <span className="mt-1 block text-xs text-orange-800 dark:text-orange-300">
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
                      ? "border border-orange-300 bg-orange-50 text-orange-900 hover:bg-orange-100 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200 dark:hover:bg-orange-900"
                      : "bg-stone-900 text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
                  }`}
                >
                  {selectedIds.includes(activePersona.id)
                    ? "Deselect persona"
                    : "Select persona"}
                </button>
              </div>
            ) : null}

            {!isEditingPersona && tags && onPersonaTagsUpdated ? (
              <div className="border-t border-stone-200 px-6 py-4 dark:border-stone-700">
                <PersonaTagPicker
                  tags={tags}
                  selectedTagIds={selectedTagIds}
                  onTagCreated={onTagCreated}
                  label="Tags"
                  onChange={updatePersonaTags}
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
    ["tags", persona.tags.map((tag) => tag.name).join(" ")],
  ];
  return fields
    .filter(([, value]) => value && terms.some((term) => value.toLowerCase().includes(term)))
    .map(([label]) => label);
}
