"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CharacterCounter } from "@/components/CharacterCounter";
import { LoadingSpinner } from "@/components/LoadingSpinner";
import { PersonaFilterMultiSelect } from "@/components/PersonaFilterMultiSelect";
import { PersonaTagPicker } from "@/components/PersonaTagPicker";
import { useToast } from "@/components/ToastProvider";
import { formatPersonaField } from "@/lib/persona-format";
import {
  EMPTY_GENERATION_CONSTRAINTS,
  GENERATION_CONSTRAINT_LABELS,
  getGenerationConstraintOptions,
  hasActiveGenerationConstraints,
  type GenerationConstraintField,
  type PersonaGenerationConstraints,
} from "@/lib/persona-generation-constraints";
import type { CreatePersonaInput, PersonaTag, PersonaWithAttributes } from "@/lib/types";

const MAX_BULK_COUNT = 20;
const MAX_DESCRIPTION_LENGTH = 2000;
const GENERATION_REQUEST_TIMEOUT_MS = 5 * 60 * 1000;

function formatElapsed(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

interface BulkPersonaGeneratorProps {
  tags: PersonaTag[];
  /** Existing personas used to populate library-derived constraint options (location, occupation). */
  personas?: PersonaWithAttributes[];
  /** Pre-select tag when user is filtering by a specific tag. */
  defaultTagId?: number | null;
  onTagCreated?: (tag: PersonaTag) => void;
  /** Expand the generator panel initially (e.g. when the library is empty). */
  defaultOpen?: boolean;
}

/**
 * Collapsible form for bulk AI persona creation on the browse personas page.
 *
 * Why: Researchers need cohorts described in plain language without pushing the
 * library below the fold on every visit.
 * How: Toggles a compact header bar or full form; POSTs count + description +
 * optional tags for saving; generated profiles are previewed before persistence.
 */
export function BulkPersonaGenerator({
  tags,
  personas = [],
  defaultTagId = null,
  onTagCreated,
  defaultOpen = false,
}: BulkPersonaGeneratorProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [count, setCount] = useState(3);
  const [description, setDescription] = useState("");
  const [submittedDescription, setSubmittedDescription] = useState("");
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>(
    defaultTagId != null ? [defaultTagId] : [],
  );
  const [constraints, setConstraints] = useState<PersonaGenerationConstraints>(
    EMPTY_GENERATION_CONSTRAINTS,
  );
  const constraintOptions = getGenerationConstraintOptions(personas);
  const constraintFields = Object.keys(constraintOptions) as GenerationConstraintField[];
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [preview, setPreview] = useState<CreatePersonaInput[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const generationStartedAtRef = useRef<number | null>(null);
  const generateInFlightRef = useRef(false);
  const saveInFlightRef = useRef(false);
  const countIsValid = Number.isInteger(count) && count >= 1 && count <= MAX_BULK_COUNT;
  const descriptionIsValid = Boolean(description.trim());

  useEffect(() => {
    if (!isGenerating || generationStartedAtRef.current == null) return;
    const updateElapsed = () => {
      setElapsedSeconds(Math.floor((Date.now() - generationStartedAtRef.current!) / 1000));
    };
    updateElapsed();
    const intervalId = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(intervalId);
  }, [isGenerating]);

  useEffect(() => {
    setSelectedTagIds(defaultTagId != null ? [defaultTagId] : []);
  }, [defaultTagId]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (generateInFlightRef.current || !description.trim() || !countIsValid) {
      return;
    }

    generateInFlightRef.current = true;
    setIsGenerating(true);
    setError(null);
    setSubmittedDescription(description.trim());
    generationStartedAtRef.current = Date.now();
    setElapsedSeconds(0);

    try {
      const response = await fetch("/api/personas/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(GENERATION_REQUEST_TIMEOUT_MS),
        body: JSON.stringify({
          action: "preview",
          count,
          description: description.trim(),
          constraints,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to generate personas");
      }

      setPreview(data.personas);
      showToast(
        `Generated ${data.personas.length} persona preview${data.personas.length === 1 ? "" : "s"}. Review before saving.`,
        "success",
      );
    } catch (submitError) {
      const message =
        submitError instanceof DOMException && submitError.name === "TimeoutError"
          ? "Generation timed out after five minutes. No personas were saved; retry when ready."
          : submitError instanceof Error
            ? submitError.message
            : "Something went wrong";
      setError(message);
      showToast(message, "error");
    } finally {
      generateInFlightRef.current = false;
      setIsGenerating(false);
      generationStartedAtRef.current = null;
    }
  }

  async function handleSave() {
    if (!preview || saveInFlightRef.current) return;
    saveInFlightRef.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/personas/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          personas: preview,
          tagIds: selectedTagIds,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to save personas");
      showToast(`Saved ${data.personas.length} persona${data.personas.length === 1 ? "" : "s"}.`, "success");
      setPreview(null);
      setDescription("");
      setConstraints(EMPTY_GENERATION_CONSTRAINTS);
      setIsOpen(false);
      router.refresh();
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : "Something went wrong";
      setError(message);
      showToast(message, "error");
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-stone-200 bg-white shadow-sm dark:border-stone-700 dark:bg-stone-900">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
            Generate personas in bulk
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Describe a cohort in plain language and review distinct profiles before saving.
          </p>
        </div>

        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls="bulk-persona-generator-panel"
          onClick={() => setIsOpen((open) => !open)}
          className={`rounded-full px-4 py-2 text-sm font-medium transition ${
            isOpen
              ? "border border-stone-300 text-stone-700 hover:bg-stone-100 dark:border-stone-600 dark:text-stone-300 dark:hover:bg-stone-800"
              : "bg-stone-900 text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
          }`}
        >
          {isOpen ? "Hide generator" : "+ Generate personas"}
        </button>
      </div>

      {isOpen ? (
        <div
          id="bulk-persona-generator-panel"
          className="border-t border-stone-200 px-6 py-5 dark:border-stone-700"
        >
          {preview ? (
            <section>
              <p role="status" className="sr-only">
                Generated {preview.length} persona previews. Review them and choose Save personas or Discard.
              </p>
              <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">Review generated personas</h3>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">Requested cohort: “{description.trim()}”</p>
              {selectedTagIds.length > 0 ? (
                <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
                  These manually selected tags will be assigned to every persona when saved:{" "}
                  <span className="font-medium text-stone-800 dark:text-stone-200">
                    {tags
                      .filter((tag) => selectedTagIds.includes(tag.id))
                      .map((tag) => tag.name)
                      .join(", ")}
                  </span>
                </p>
              ) : (
                <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
                  No tags selected for this cohort.
                </p>
              )}
              <ul className="mt-4 grid gap-3 md:grid-cols-2">
                {preview.map((persona, index) => (
                  <li key={`${persona.name}-${index}`} className="rounded-xl border border-stone-200 bg-stone-50 p-4 dark:border-stone-700 dark:bg-stone-800">
                    <h4 className="font-medium text-stone-900 dark:text-stone-100">{persona.name}{persona.age != null ? `, ${persona.age}` : ""}</h4>
                    <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                      {[persona.occupation, formatPersonaField("location", persona.location)].filter(Boolean).join(" · ")}
                    </p>
                    <p className="mt-2 text-sm text-stone-700 dark:text-stone-300">{persona.backstory}</p>
                    {persona.motivations ? <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{persona.motivations}</p> : null}
                    {persona.biases ? <p className="mt-1 text-sm text-stone-600 dark:text-stone-400"><strong>Biases:</strong> {persona.biases}</p> : null}
                    {persona.communication_style ? <p className="mt-1 text-sm text-stone-600 dark:text-stone-400"><strong>Communication:</strong> {persona.communication_style}</p> : null}
                    <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
                      {[formatPersonaField("gender", persona.gender), formatPersonaField("income_bracket", persona.income_bracket), formatPersonaField("marital_status", persona.marital_status)].filter(Boolean).join(" · ")}
                    </p>
                    {persona.attributes?.length ? (
                      <ul className="mt-3 flex flex-wrap gap-1.5">
                        {persona.attributes.map((attribute, attributeIndex) => (
                          <li key={`${attribute.category}-${attribute.attribute}-${attributeIndex}`} className="rounded-full bg-white px-2.5 py-1 text-xs text-stone-700 dark:bg-stone-900 dark:text-stone-300">
                            <span className="font-medium">{attribute.category.replace("_", " ")}:</span> {attribute.attribute}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
              {error ? <p className="mt-4 text-sm text-red-600" role="alert">{error}</p> : null}
              <div className="mt-6 flex flex-wrap gap-3">
                <button type="button" onClick={() => void handleSave()} disabled={isSaving} className="rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900">
                  {isSaving ? <><LoadingSpinner label="Saving personas" /> <span className="ml-2">Saving…</span></> : "Save personas"}
                </button>
                <button type="button" disabled={isSaving} onClick={() => { setPreview(null); setSubmittedDescription(""); setError(null); }} className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 disabled:opacity-50 dark:border-stone-600 dark:text-stone-300">
                  Discard
                </button>
              </div>
            </section>
          ) : (
          <form onSubmit={handleSubmit}>
          {isGenerating && submittedDescription ? (
            <p className="mb-4 rounded-xl bg-stone-100 px-4 py-3 text-sm text-stone-700 dark:bg-stone-800 dark:text-stone-300">
              Requested cohort: “{submittedDescription}”
              <span className="ml-2 animate-pulse">Generating preview…</span>
              <span aria-live="off" className="ml-2">
                Elapsed {formatElapsed(elapsedSeconds)} · provider timing varies; larger cohorts may take several minutes.
              </span>
            </p>
          ) : null}
          <div className="grid gap-4 md:grid-cols-[140px_1fr]">
            <label className="block text-sm">
              <span className="font-medium text-stone-700 dark:text-stone-300">How many?</span>
              <input
                id="bulk-persona-count"
                type="number"
                min={1}
                max={MAX_BULK_COUNT}
                value={count}
                onChange={(event) => { setCount(Number(event.target.value)); setError(null); }}
                aria-invalid={!countIsValid}
                aria-describedby={!countIsValid ? "bulk-persona-count-error" : undefined}
                placeholder="3"
                disabled={isGenerating}
                className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-stone-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
              />
              <span className="mt-1 block text-xs text-stone-400 dark:text-stone-500">
                Up to {MAX_BULK_COUNT}
              </span>
              {!countIsValid ? (
                <span id="bulk-persona-count-error" className="mt-1 block text-xs text-red-600" role="alert">
                  Enter a whole number from 1 to {MAX_BULK_COUNT}.
                </span>
              ) : null}
            </label>

            <label className="block text-sm">
              <span className="font-medium text-stone-700 dark:text-stone-300">What should they be like?</span>
              <textarea
                id="bulk-persona-description"
                value={description}
                onChange={(event) => { setDescription(event.target.value); setError(null); }}
                aria-invalid={!descriptionIsValid}
                aria-describedby={`bulk-description-count${!descriptionIsValid ? " bulk-description-error" : ""}`}
                rows={4}
                maxLength={MAX_DESCRIPTION_LENGTH}
                disabled={isGenerating}
                placeholder="e.g. Five suburban parents in their 30s–40s who are skeptical of subscription apps but care about family budgeting and privacy."
                className="mt-2 w-full resize-y rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-stone-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
              />
              <CharacterCounter id="bulk-description-count" value={description} maxLength={MAX_DESCRIPTION_LENGTH} />
              {!descriptionIsValid ? (
                <span id="bulk-description-error" className="mt-1 block text-xs text-red-600" role="alert">
                  Describe the cohort before generating personas.
                </span>
              ) : null}
            </label>
          </div>

          <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-4 dark:border-stone-700 dark:bg-stone-800/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium text-stone-700 dark:text-stone-300">
                  Cohort constraints (optional)
                </h3>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  Pre-select options to apply to every persona generated in this turn.
                </p>
              </div>
              {hasActiveGenerationConstraints(constraints) ? (
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setConstraints(EMPTY_GENERATION_CONSTRAINTS)}
                  className="rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700"
                >
                  Clear constraints
                </button>
              ) : null}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {constraintFields.map((field) => {
                const options = constraintOptions[field];
                if (!options || options.length === 0) return null;
                return (
                  <PersonaFilterMultiSelect
                    key={field}
                    label={GENERATION_CONSTRAINT_LABELS[field]}
                    options={options}
                    selected={constraints[field]}
                    onChange={(selected) =>
                      setConstraints((current) => ({ ...current, [field]: selected }))
                    }
                  />
                );
              })}
            </div>
          </div>

          <div className="mt-4 max-w-xl">
            <PersonaTagPicker
              tags={tags}
              selectedTagIds={selectedTagIds}
              onChange={setSelectedTagIds}
              onTagCreated={onTagCreated}
              label="Assign tags to generated personas (optional)"
              disabled={isGenerating}
            />
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              Selected tags are manually assigned to every persona in the cohort when you save.
            </p>
          </div>

          {error ? <p className="mt-4 text-sm text-red-600" role="alert">{error}</p> : null}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!descriptionIsValid || !countIsValid || isGenerating}
              className="rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-700 active:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-400 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 dark:disabled:bg-stone-600"
            >
              {isGenerating ? <><LoadingSpinner label="Generating personas" /> <span className="ml-2">Generating preview…</span></> : error ? "Retry generation" : "Generate personas"}
            </button>
            {!descriptionIsValid || !countIsValid ? (
              <p className="text-xs text-stone-500 dark:text-stone-400" aria-live="polite">
                {!descriptionIsValid ? "Add a cohort description. " : ""}
                {!countIsValid ? `Choose a count from 1 to ${MAX_BULK_COUNT}.` : ""}
              </p>
            ) : null}
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => setIsOpen(false)}
              className="rounded-full px-4 py-2 text-sm font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            >
              Cancel
            </button>
          </div>
          </form>
          )}
        </div>
      ) : null}
    </section>
  );
}
