"use client";

import { IconChevronLeft } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { PersonaMasterDetail } from "@/components/PersonaMasterDetail";
import { PersonaPickerBrowseTools } from "@/components/PersonaPickerBrowseTools";
import { CharacterCounter } from "@/components/CharacterCounter";
import { LoadingSpinner } from "@/components/LoadingSpinner";
import { useToast } from "@/components/ToastProvider";
import {
  buildPersonaCounts,
  filterByFolderView,
  folderViewEmptyMessage,
  type FolderView,
} from "@/lib/persona-folder-view";
import {
  EMPTY_PERSONA_FILTERS,
  filterPersonas,
  type PersonaFilters,
} from "@/lib/persona-filters";
import type { PersonaFolderTreeNode, PersonaWithAttributes } from "@/lib/types";

const MAX_TITLE_LENGTH = 200;
const MAX_TOPIC_LENGTH = 2000;

type SetupStep = "details" | "personas";

interface SessionSetupProps {
  personas: PersonaWithAttributes[];
  folderTree: PersonaFolderTreeNode[];
}

/**
 * Two-step session creation: name the study first, then focus on persona selection
 * without the full library chrome competing for attention on one screen.
 */
export function SessionSetup({ personas, folderTree }: SessionSetupProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [step, setStep] = useState<SetupStep>("details");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [topic, setTopic] = useState("");
  const [title, setTitle] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folderView, setFolderView] = useState<FolderView>({ type: "all" });
  const [activePersonaId, setActivePersonaId] = useState<number | null>(
    personas[0]?.id ?? null,
  );
  const [filters, setFilters] = useState<PersonaFilters>(EMPTY_PERSONA_FILTERS);

  const personaCounts = useMemo(
    () => buildPersonaCounts(personas),
    [personas],
  );

  const folderScopedPersonas = useMemo(
    () => filterByFolderView(personas, folderView),
    [personas, folderView],
  );

  const filteredPersonas = useMemo(
    () => filterPersonas(folderScopedPersonas, filters),
    [folderScopedPersonas, filters],
  );

  const selectedPersonas = useMemo(() => {
    const byId = new Map(personas.map((persona) => [persona.id, persona]));
    return selectedIds
      .map((id) => byId.get(id))
      .filter((persona): persona is PersonaWithAttributes => persona != null);
  }, [personas, selectedIds]);

  const trimmedTitle = title.trim();
  const trimmedTopic = topic.trim();
  const canStartSession =
    selectedIds.length > 0 && trimmedTitle.length > 0 && !isCreating;

  const structuredFiltersActive =
    filters.gender.length > 0 ||
    filters.location.length > 0 ||
    filters.income_bracket.length > 0 ||
    filters.occupation.length > 0 ||
    filters.education.length > 0 ||
    filters.marital_status.length > 0 ||
    filters.tech_savviness.length > 0;

  function togglePersona(personaId: number) {
    setSelectedIds((current) =>
      current.includes(personaId)
        ? current.filter((id) => id !== personaId)
        : [...current, personaId],
    );
  }

  function continueToPersonas() {
    if (trimmedTitle.length === 0) {
      setError("Enter a name for this session.");
      return;
    }
    setError(null);
    setStep("personas");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (step === "details") {
      continueToPersonas();
      return;
    }

    if (!canStartSession) {
      if (selectedIds.length === 0) {
        setError("Select at least one persona.");
      } else if (trimmedTitle.length === 0) {
        setError("Enter a name for this session.");
        setStep("details");
      }
      return;
    }

    setIsCreating(true);
    setError(null);

    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          topic: trimmedTopic || undefined,
          personaIds: selectedIds,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to create session");
      }

      router.push(`/research/${data.session.id}`);
    } catch (submitError) {
      const message = submitError instanceof Error ? submitError.message : "Something went wrong";
      setError(message);
      showToast(message, "error");
    } finally {
      setIsCreating(false);
    }
  }

  const emptyMessage =
    personas.length === 0
      ? "No personas yet. Add personas in the library before creating a session."
      : filteredPersonas.length === 0 && filters.keyword.trim()
        ? `No personas match “${filters.keyword.trim()}”. Clear the search or adjust filters.`
        : filteredPersonas.length === 0 && structuredFiltersActive
          ? "No personas match the active filters."
          : folderView.type === "folder"
            ? "No personas in this folder."
            : folderView.type === "unfiled"
              ? "No unfiled personas."
              : folderViewEmptyMessage(folderView);

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm dark:border-stone-700 dark:bg-stone-900"
    >
      <ol
        className="flex items-center gap-2 text-sm"
        aria-label="Session setup progress"
      >
        <li
          className={`flex items-center gap-2 font-medium ${
            step === "details"
              ? "text-orange-800 dark:text-orange-300"
              : "text-stone-500 dark:text-stone-400"
          }`}
        >
          <span
            className={`inline-flex size-6 items-center justify-center rounded-full text-xs ${
              step === "details"
                ? "bg-orange-600 text-white"
                : "bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200"
            }`}
            aria-hidden
          >
            1
          </span>
          Session details
        </li>
        <li className="h-px flex-1 bg-stone-200 dark:bg-stone-700" aria-hidden />
        <li
          className={`flex items-center gap-2 font-medium ${
            step === "personas"
              ? "text-orange-800 dark:text-orange-300"
              : "text-stone-500 dark:text-stone-400"
          }`}
        >
          <span
            className={`inline-flex size-6 items-center justify-center rounded-full text-xs ${
              step === "personas"
                ? "bg-orange-600 text-white"
                : "border border-stone-300 text-stone-500 dark:border-stone-600 dark:text-stone-400"
            }`}
            aria-hidden
          >
            2
          </span>
          Choose personas
        </li>
      </ol>

      {step === "details" ? (
        <div className="mt-6 space-y-6">
          <div>
            <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
              New research session
            </h2>
            <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
              Name the session and add optional context. You&apos;ll pick personas on the next step.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium text-stone-700 dark:text-stone-300">
                Session name{" "}
                <span className="font-normal text-stone-500 dark:text-stone-400">(required)</span>
              </span>
              <input
                id="new-session-title"
                value={title}
                aria-describedby="new-session-title-count"
                onChange={(event) => {
                  setTitle(event.target.value);
                  if (error === "Enter a name for this session.") {
                    setError(null);
                  }
                }}
                maxLength={MAX_TITLE_LENGTH}
                required
                disabled={isCreating}
                placeholder="Pricing experiment"
                className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-stone-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
              />
              <CharacterCounter id="new-session-title-count" value={title} maxLength={MAX_TITLE_LENGTH} />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-stone-700 dark:text-stone-300">Research topic</span>
              <input
                id="new-session-topic"
                value={topic}
                aria-describedby="new-session-topic-count"
                onChange={(event) => setTopic(event.target.value)}
                maxLength={MAX_TOPIC_LENGTH}
                disabled={isCreating}
                placeholder="Subscription pricing for a productivity app"
                className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-stone-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
              />
              <CharacterCounter id="new-session-topic-count" value={topic} maxLength={MAX_TOPIC_LENGTH} />
            </label>
          </div>

          {error ? (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={personas.length === 0}
            className="rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 dark:disabled:bg-stone-600"
          >
            Continue to persona selection
          </button>
          {personas.length === 0 ? (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Add at least one persona in the library before starting research.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 dark:border-stone-700 dark:bg-stone-800/40">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">
                Session
              </p>
              <p className="mt-0.5 truncate font-semibold text-stone-900 dark:text-stone-100">
                {trimmedTitle}
              </p>
              {trimmedTopic ? (
                <p className="mt-1 line-clamp-2 text-sm text-stone-600 dark:text-stone-400">
                  {trimmedTopic}
                </p>
              ) : (
                <p className="mt-1 text-sm text-stone-500 dark:text-stone-500">
                  No research topic added
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setStep("details");
                setError(null);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-600 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <IconChevronLeft className="size-3.5" stroke={2} aria-hidden />
              Edit details
            </button>
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-stone-700 dark:text-stone-300">
              Select personas ({selectedIds.length} selected
              {filteredPersonas.length !== personas.length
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
                    className="inline-flex items-center gap-1.5 rounded-full border border-orange-300 bg-white py-1 pl-3 pr-1.5 text-xs font-medium text-stone-800 dark:border-orange-700 dark:bg-stone-900 dark:text-stone-200"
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
                panelId="session-setup-browse-tools"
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

          {error ? (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 border-t border-stone-200 pt-5 dark:border-stone-700">
            <button
              type="submit"
              disabled={!canStartSession}
              className="rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 dark:disabled:bg-stone-600"
            >
              {isCreating ? (
                <>
                  <LoadingSpinner label="Creating research session" />{" "}
                  <span className="ml-2">Creating session…</span>
                </>
              ) : error ? (
                "Retry creating session"
              ) : (
                "Start research session"
              )}
            </button>
            {!canStartSession && !isCreating ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Select at least one persona to continue.
              </p>
            ) : null}
          </div>
        </div>
      )}
    </form>
  );
}