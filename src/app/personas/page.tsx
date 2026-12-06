import { Suspense } from "react";
import type { Metadata } from "next";

import { PersonaLibrary } from "@/components/PersonaLibrary";
import { listPersonas } from "@/lib/personas";
import { listTags } from "@/lib/tags";
import type { PersonaWithAttributes, PersonaTag } from "@/lib/types";

export const metadata: Metadata = {
  title: "Personas — Persona Lab",
  description: "Browse and generate synthetic user personas for research studies",
};

// Always load personas at request time — the DB is not reachable during `next build`.
export const dynamic = "force-dynamic";

export default async function PersonasPage() {
  let personas: PersonaWithAttributes[] = [];
  let tags: PersonaTag[] = [];
  let error: string | null = null;

  try {
    const [loadedPersonas, loadedTags] = await Promise.all([
      listPersonas(),
      listTags(),
    ]);
    personas = loadedPersonas;
    tags = loadedTags;
  } catch (loadError) {
    console.error("Failed to load personas:", loadError);
    error =
      "Could not load personas. Check DATABASE_URL and the Railway deploy logs for database initialization errors.";
  }

  const hasPersonas = personas.length > 0;

  return (
    <div className="mx-auto max-w-6xl px-6 py-4">
      {/* Compact header, matching the /research/[id] detail pages. */}
      <div className="mb-3">
        <h1 className="text-xl font-semibold text-stone-900 dark:text-stone-100">Persona library</h1>
        <p className="mt-0.5 max-w-2xl text-sm text-stone-600 dark:text-stone-400">
          Reusable fictional users with structured attributes for synthetic research.
          Organize them with manually assigned tags.
        </p>
      </div>

      {error ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-400">
          {error}
        </p>
      ) : (
        <>
          {!hasPersonas ? (
            <p className="mb-6 rounded-2xl border border-stone-200 bg-white px-5 py-4 text-sm text-stone-600 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400">
              No personas yet. Generate personas above or run{" "}
              <code className="font-mono">db/seed.sql</code> against your database.
            </p>
          ) : null}
          <Suspense
            fallback={
              <p className="text-sm text-stone-500 dark:text-stone-400">
                Loading persona library…
              </p>
            }
          >
            <PersonaLibrary personas={personas} initialTags={tags} />
          </Suspense>
        </>
      )}
    </div>
  );
}
