import { SessionList } from "@/components/SessionList";
import { SessionSetup } from "@/components/SessionSetup";
import { listPersonas } from "@/lib/personas";
import { listSessions } from "@/lib/sessions";
import type { PersonaWithAttributes, ResearchSession } from "@/lib/types";

// Always load research data at request time — the DB is not reachable during `next build`.
export const dynamic = "force-dynamic";

export default async function ResearchPage() {
  let personas: PersonaWithAttributes[] = [];
  let sessions: ResearchSession[] = [];
  let error: string | null = null;

  try {
    [personas, sessions] = await Promise.all([listPersonas(), listSessions()]);
  } catch (loadError) {
    console.error("Failed to load research data:", loadError);
    error =
      "Could not load research data. Check DATABASE_URL and run db/schema.sql.";
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold text-stone-900">Research</h1>
        <p className="mt-2 max-w-2xl text-stone-600">
          Start a session with selected personas, then ask questions and review synthesized findings.
        </p>
      </div>

      {error ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
          {error}
        </p>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
          <SessionSetup personas={personas} />

          <aside className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
              Recent sessions
            </h2>
            <SessionList sessions={sessions} />
          </aside>
        </div>
      )}
    </div>
  );
}
