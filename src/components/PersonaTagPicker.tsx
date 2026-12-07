"use client";

import { useId, useState } from "react";
import type { PersonaTag } from "@/lib/types";

interface PersonaTagPickerProps {
  tags: PersonaTag[];
  selectedTagIds: number[];
  onChange: (tagIds: number[]) => void;
  onTagCreated?: (tag: PersonaTag) => void;
  disabled?: boolean;
  label?: string;
}

/**
 * Multi-select tag picker with optional inline tag creation.
 *
 * Why: Used both when manually assigning tags to a persona and when
 * pre-assigning tags to a bulk-generated cohort.
 */
export function PersonaTagPicker({
  tags,
  selectedTagIds,
  onChange,
  onTagCreated,
  disabled = false,
  label = "Tags",
}: PersonaTagPickerProps) {
  const newTagInputId = useId();
  const [newTagName, setNewTagName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleTag(tagId: number) {
    if (disabled) return;
    if (selectedTagIds.includes(tagId)) {
      onChange(selectedTagIds.filter((id) => id !== tagId));
    } else {
      onChange([...selectedTagIds, tagId]);
    }
  }

  async function handleCreateTag() {
    const trimmed = newTagName.trim();
    if (!trimmed || !onTagCreated || isCreating || disabled) return;

    setIsCreating(true);
    setError(null);
    try {
      const response = await fetch("/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await response.json()) as {
        tag?: PersonaTag;
        error?: string;
      };
      if (!response.ok || !data.tag) {
        throw new Error(data.error ?? "Failed to create tag");
      }

      onTagCreated(data.tag);
      if (!selectedTagIds.includes(data.tag.id)) {
        onChange([...selectedTagIds, data.tag.id]);
      }
      setNewTagName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create tag");
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-stone-700 dark:text-stone-300">{label}</legend>
      {tags.length > 0 ? (
        <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
          {tags.map((tag) => {
            const isSelected = selectedTagIds.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                onClick={() => toggleTag(tag.id)}
                className={`min-h-12 rounded-full px-4 py-2 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 disabled:cursor-not-allowed disabled:opacity-60 ${
                  isSelected
                    ? "bg-amber-700 text-white hover:bg-amber-800"
                    : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700"
                }`}
              >
                {tag.name}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-stone-500">No tags yet. Create one below.</p>
      )}

      {onTagCreated ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input
            id={newTagInputId}
            type="text"
            value={newTagName}
            onChange={(event) => setNewTagName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void handleCreateTag();
              }
            }}
            placeholder="New tag name…"
            maxLength={50}
            disabled={disabled || isCreating}
            aria-label="New tag name"
            aria-describedby={`${newTagInputId}-count`}
            className="min-h-12 w-48 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 shadow-sm focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
          />
          <span id={`${newTagInputId}-count`} aria-live="off" className="text-xs text-stone-500 dark:text-stone-400">
            {newTagName.length}/50
          </span>
          <button
            type="button"
            disabled={disabled || isCreating || !newTagName.trim()}
            onClick={() => void handleCreateTag()}
            className="min-h-12 rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700"
          >
            {isCreating ? "Adding…" : "Add tag"}
          </button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
