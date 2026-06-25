"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { PersonaDetailModal } from "@/components/PersonaDetailModal";
import { PersonaFilterBar } from "@/components/PersonaFilterBar";
import {
  EMPTY_PERSONA_FILTERS,
  filterPersonas,
  type PersonaFilters,
} from "@/lib/persona-filters";
import type { PersonaWithAttributes } from "@/lib/types";

interface SessionSetupProps {
  personas: PersonaWithAttributes[];
}

export function SessionSetup({ personas }: SessionSetupProps) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [topic, setTopic] = useState("");
  const [title, setTitle] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailPersona, setDetailPersona] = useState<PersonaWithAttributes | null>(
    null,
  );
  const [filters, setFilters] = useState<PersonaFilters>(EMPTY_PERSONA_FILTERS);
  const filteredPersonas = useMemo(
    () => filterPersonas(personas, filters),
    [personas, filters],
  );

  function togglePersona(personaId: number) {
    setSelectedIds((current) =>
      current.includes(personaId)
        ? current.filter((id) => id !== personaId)
        : [...current, personaId],
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (selectedIds.length === 0 || isCreating) {
      return;
    }

    setIsCreating(true);
    setError(null);

    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || undefined,
          topic: topic.trim() || undefined,
          personaIds: selectedIds,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to create session");
      }

      router.push(`/research/${data.session.id}`);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Something went wrong",
      );
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
    >
      <h2 className="text-lg font-semibold text-stone-900">New research session</h2>
      <p className="mt-1 text-sm text-stone-500">
        Choose personas and optional context before starting the chat.
      </p>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <label className="block text-sm">
          <span className="font-medium text-stone-700">Session title</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Pricing experiment"
            className="mt-2 w-full rounded-xl border border-stone-300 px-4 py-2.5 text-stone-900"
          />
        </label>

        <label className="block text-sm">
          <span className="font-medium text-stone-700">Research topic</span>
          <input
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            placeholder="Subscription pricing for a productivity app"
            className="mt-2 w-full rounded-xl border border-stone-300 px-4 py-2.5 text-stone-900"
          />
        </label>
      </div>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium text-stone-700">
          Select personas ({selectedIds.length} selected
          {filteredPersonas.length !== personas.length
            ? ` · ${filteredPersonas.length} shown`
            : ""}
          )
        </legend>

        <div className="mt-3">
          <PersonaFilterBar
            personas={personas}
            filters={filters}
            onFiltersChange={setFilters}
            filteredCount={filteredPersonas.length}
          />
        </div>

        {filteredPersonas.length === 0 ? (
          <p className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">
            No personas match your filters. Try different keywords or clear the filters.
          </p>
        ) : (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {filteredPersonas.map((persona) => {
            const checked = selectedIds.includes(persona.id);
            const summary = [persona.age, persona.occupation, persona.location]
              .filter(Boolean)
              .join(" · ");

            return (
              <div
                key={persona.id}
                className={`flex items-start gap-2 rounded-xl border px-4 py-3 transition ${
                  checked
                    ? "border-amber-300 bg-amber-50"
                    : "border-stone-200 hover:border-stone-300"
                }`}
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => togglePersona(persona.id)}
                    className="mt-1 size-4 shrink-0 accent-amber-600"
                  />
                  <span className="min-w-0">
                    <span className="block font-medium text-stone-900">
                      {persona.name}
                    </span>
                    {summary ? (
                      <span className="block text-sm text-stone-500">{summary}</span>
                    ) : null}
                    {persona.tech_savviness ? (
                      <span className="mt-1 inline-block rounded-full bg-white/80 px-2 py-0.5 text-xs text-amber-800">
                        {persona.tech_savviness}
                      </span>
                    ) : null}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setDetailPersona(persona)}
                  className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-white/80 hover:text-stone-800"
                >
                  Details
                </button>
              </div>
            );
          })}
          </div>
        )}
      </fieldset>

      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}

      <button
        type="submit"
        disabled={selectedIds.length === 0 || isCreating}
        className="mt-6 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400"
      >
        {isCreating ? "Creating session..." : "Start research session"}
      </button>

      {detailPersona ? (
        <PersonaDetailModal
          persona={detailPersona}
          isSelected={selectedIds.includes(detailPersona.id)}
          onToggleSelect={() => togglePersona(detailPersona.id)}
          onClose={() => setDetailPersona(null)}
        />
      ) : null}
    </form>
  );
}
