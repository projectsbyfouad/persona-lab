"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { CharacterCounter } from "@/components/CharacterCounter";
import { PersonaFolderPicker } from "@/components/PersonaFolderPicker";
import { useToast } from "@/components/ToastProvider";
import type { PersonaFolderTreeNode } from "@/lib/types";

const MAX_BULK_COUNT = 20;
const MAX_DESCRIPTION_LENGTH = 2000;

interface BulkPersonaGeneratorProps {
  folderTree: PersonaFolderTreeNode[];
  /** Pre-select folder when user is browsing a specific folder. */
  defaultFolderId?: number | null;
}

/**
 * Form for bulk AI persona creation on the browse personas page.
 *
 * Why: Researchers need cohorts described in plain language, not manual SQL or forms per persona.
 * How: POSTs count + description + optional folder to /api/personas/generate, then refreshes the grid.
 */
export function BulkPersonaGenerator({
  folderTree,
  defaultFolderId = null,
}: BulkPersonaGeneratorProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [count, setCount] = useState(3);
  const [description, setDescription] = useState("");
  const [folderId, setFolderId] = useState<number | null>(defaultFolderId);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isGenerating || !description.trim()) {
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      const response = await fetch("/api/personas/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          count,
          description: description.trim(),
          folderId,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to generate personas");
      }

      const createdCount = Array.isArray(data.personas)
        ? data.personas.length
        : count;

      showToast(
        `Created ${createdCount} persona${createdCount === 1 ? "" : "s"}.`,
        "success",
      );
      setDescription("");
      router.refresh();
    } catch (submitError) {
      const message =
        submitError instanceof Error
          ? submitError.message
          : "Something went wrong";
      setError(message);
      showToast(message, "error");
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm dark:border-stone-700 dark:bg-stone-900"
    >
      <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
        Generate personas in bulk
      </h2>
      <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
        Describe the kind of fictional users you want. Gemini will create distinct
        profiles and add them to your library.
      </p>

      <div className="mt-6 grid gap-4 md:grid-cols-[140px_1fr]">
        <label className="block text-sm">
          <span className="font-medium text-stone-700 dark:text-stone-300">How many?</span>
          <input
            type="number"
            min={1}
            max={MAX_BULK_COUNT}
            value={count}
            onChange={(event) => setCount(Number(event.target.value))}
            placeholder="3"
            disabled={isGenerating}
            className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-stone-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
          />
          <span className="mt-1 block text-xs text-stone-400 dark:text-stone-500">
            Up to {MAX_BULK_COUNT}
          </span>
        </label>

        <label className="block text-sm">
          <span className="font-medium text-stone-700 dark:text-stone-300">What should they be like?</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={4}
            maxLength={MAX_DESCRIPTION_LENGTH}
            disabled={isGenerating}
            placeholder="e.g. Five suburban parents in their 30s–40s who are skeptical of subscription apps but care about family budgeting and privacy."
            className="mt-2 w-full resize-y rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-stone-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
          />
          <CharacterCounter value={description} maxLength={MAX_DESCRIPTION_LENGTH} />
        </label>
      </div>

      <div className="mt-4 max-w-md">
        <PersonaFolderPicker
          tree={folderTree}
          value={folderId}
          onChange={setFolderId}
        />
      </div>

      {error ? <p className="mt-4 text-sm text-red-600" role="alert">{error}</p> : null}

      <button
        type="submit"
        disabled={!description.trim() || isGenerating}
        className="mt-6 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-700 active:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-400 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 dark:disabled:bg-stone-600"
      >
        {isGenerating ? "Generating personas..." : "Generate personas"}
      </button>
    </form>
  );
}
