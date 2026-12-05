import { Suspense } from "react";
import type { Metadata } from "next";

import { ResearchHub } from "@/components/ResearchHub";
import { buildFolderTree, listFolders } from "@/lib/folders";
import { listPersonas } from "@/lib/personas";
import { listSessions } from "@/lib/sessions";
import type { PersonaFolderTreeNode, PersonaWithAttributes, ResearchSession } from "@/lib/types";

export const metadata: Metadata = {
  title: "Research — Persona Lab",
  description: "Start research sessions and chat with synthetic personas",
};

// Always load research data at request time — the DB is not reachable during `next build`.
export const dynamic = "force-dynamic";

export default async function ResearchPage() {
  let personas: PersonaWithAttributes[] = [];
  let folderTree: PersonaFolderTreeNode[] = [];
  let sessions: ResearchSession[] = [];
  let error: string | null = null;

  try {
    const [loadedPersonas, folders, loadedSessions] = await Promise.all([
      listPersonas(),
      listFolders(),
      listSessions(),
    ]);
    personas = loadedPersonas;
    folderTree = buildFolderTree(folders);
    sessions = loadedSessions;
  } catch (loadError) {
    console.error("Failed to load research data:", loadError);
    error =
      "Could not load research data. Check DATABASE_URL and the Railway deploy logs for database initialization errors.";
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold text-stone-900 dark:text-stone-100">Research</h1>
        <p className="mt-2 max-w-2xl text-stone-600 dark:text-stone-400">
          Start a session with selected personas, then ask questions and review synthesized findings.
        </p>
      </div>

      {error ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-400">
          {error}
        </p>
      ) : (
        <Suspense
          fallback={
            <p className="text-sm text-stone-500 dark:text-stone-400">
              Loading research…
            </p>
          }
        >
          <ResearchHub personas={personas} folderTree={folderTree} sessions={sessions} />
        </Suspense>
      )}
    </div>
  );
}
