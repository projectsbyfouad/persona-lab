import { BulkPersonaGenerator } from "@/components/BulkPersonaGenerator";
import { PersonaCard } from "@/components/PersonaCard";
import { listPersonas } from "@/lib/personas";
import type { PersonaWithAttributes } from "@/lib/types";

// Always load personas at request time — the DB is not reachable during `next build`.
export const dynamic = "force-dynamic";

export default async function PersonasPage() {
  let personas: PersonaWithAttributes[] = [];
  let error: string | null = null;

  try {
    personas = await listPersonas();
  } catch (loadError) {
    console.error("Failed to load personas:", loadError);
    error =
      "Could not load personas. Check DATABASE_URL and run db/schema.sql plus db/seed.sql.";
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold text-stone-900">Persona library</h1>
        <p className="mt-2 max-w-2xl text-stone-600">
          Reusable fictional users with structured attributes for synthetic research.
        </p>
      </div>

      <div className="mb-8">
        <BulkPersonaGenerator />
      </div>

      {error ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
          {error}
        </p>
      ) : personas.length === 0 ? (
        <p className="rounded-2xl border border-stone-200 bg-white px-5 py-4 text-sm text-stone-600">
          No personas yet. Use the form above to generate some, or run{" "}
          <code className="font-mono">db/seed.sql</code> against your database.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {personas.map((persona) => (
            <PersonaCard key={persona.id} persona={persona} />
          ))}
        </div>
      )}
    </div>
  );
}
