"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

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
            className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-2.5 text-stone-900 outline-none ring-amber-500 focus:ring-2"
          />
        </label>

        <label className="block text-sm">
          <span className="font-medium text-stone-700">Research topic</span>
          <input
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            placeholder="Subscription pricing for a productivity app"
            className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-2.5 text-stone-900 outline-none ring-amber-500 focus:ring-2"
          />
        </label>
      </div>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium text-stone-700">
          Select personas ({selectedIds.length} selected)
        </legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {personas.map((persona) => {
            const checked = selectedIds.includes(persona.id);

            return (
              <label
                key={persona.id}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition ${
                  checked
                    ? "border-amber-300 bg-amber-50"
                    : "border-stone-200 hover:border-stone-300"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => togglePersona(persona.id)}
                  className="mt-1"
                />
                <span>
                  <span className="block font-medium text-stone-900">
                    {persona.name}
                  </span>
                  <span className="block text-sm text-stone-500">
                    {[persona.age, persona.occupation].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}

      <button
        type="submit"
        disabled={selectedIds.length === 0 || isCreating}
        className="mt-6 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400"
      >
        {isCreating ? "Creating session..." : "Start research session"}
      </button>
    </form>
  );
}
