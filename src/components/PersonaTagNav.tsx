"use client";

import type { PersonaTag } from "@/lib/types";
import type { PersonaTagCounts } from "@/lib/persona-tag-view";

interface PersonaTagNavProps {
  tags: PersonaTag[];
  selectedTagId: number | null;
  counts: PersonaTagCounts;
  onSelect: (tagId: number | null) => void;
}

/**
 * Render flat, reusable persona tags as a filter.
 *
 * Why: A persona may have several manual tags, so navigation cannot assume a
 * single parent/child location. How: Each tag row selects a filtered persona
 * set and shows its current assignment count.
 */
export function PersonaTagNav({
  tags,
  selectedTagId,
  counts,
  onSelect,
}: PersonaTagNavProps) {
  return (
    <nav
      aria-label="Filter personas by tag"
      className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-stone-700 dark:bg-stone-900"
    >
      <h2 className="mb-3 text-sm font-semibold text-stone-900 dark:text-stone-100">
        Tags
      </h2>
      <ul className="custom-scrollbar flex max-h-64 flex-col gap-1 overflow-y-auto">
        <li>
          <button
            type="button"
            aria-pressed={selectedTagId == null}
            onClick={() => onSelect(null)}
            className={`flex min-h-12 w-full items-center justify-between rounded-xl px-3 text-left text-sm transition hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 dark:hover:bg-stone-800 ${
              selectedTagId == null
                ? "bg-amber-50 font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
                : "text-stone-700 dark:text-stone-300"
            }`}
          >
            <span>All personas</span>
            <span className="text-xs text-stone-500 dark:text-stone-400">{counts.all}</span>
          </button>
        </li>
        {tags.map((tag) => (
          <li key={tag.id}>
            <button
              type="button"
              aria-pressed={selectedTagId === tag.id}
              onClick={() => onSelect(tag.id)}
              className={`flex min-h-12 w-full items-center justify-between rounded-xl px-3 text-left text-sm transition hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 dark:hover:bg-stone-800 ${
                selectedTagId === tag.id
                  ? "bg-amber-50 font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
                  : "text-stone-700 dark:text-stone-300"
              }`}
            >
              <span className="truncate">{tag.name}</span>
              <span className="ml-2 shrink-0 text-xs text-stone-500 dark:text-stone-400">
                {counts.byTag[tag.id] ?? 0}
              </span>
            </button>
          </li>
        ))}
        {tags.length === 0 ? (
          <li className="px-3 py-2 text-xs text-stone-500 dark:text-stone-400">
            Add tags while assigning them to a persona or generating a cohort.
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
