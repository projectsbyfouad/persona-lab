import { Suspense } from "react";
import type { Metadata } from "next";

import { PersonaLibrary } from "@/components/PersonaLibrary";
import { buildFolderTree, listFolders } from "@/lib/folders";
import { listPersonas } from "@/lib/personas";
import type { PersonaFolderTreeNode, PersonaWithAttributes } from "@/lib/types";

export const metadata: Metadata = {
  title: "Personas — Persona Lab",
  description: "Browse and generate synthetic user personas for research studies",
};

// Always load personas at request time — the DB is not reachable during `next build`.
export const dynamic = "force-dynamic";

export default async function PersonasPage() {
  let personas: PersonaWithAttributes[] = [];
  let folderTree: PersonaFolderTreeNode[] = [];
  let error: string | null = null;

  try {
    const [loadedPersonas, folders] = await Promise.all([
      listPersonas(),
      listFolders(),
    ]);
    personas = loadedPersonas;
    folderTree = buildFolderTree(folders);
  } catch (loadError) {
    console.error("Failed to load personas:", loadError);
    error =
      "Could not load personas. Check DATABASE_URL and the Railway deploy logs for database initialization errors.";
  }

  const hasPersonas = personas.length > 0;

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold text-stone-900 dark:text-stone-100">Persona library</h1>
        <p className="mt-2 max-w-2xl text-stone-600 dark:text-stone-400">
          Reusable fictional users with structured attributes for synthetic research.
          Organize them into folders and subfolders.
        </p>
      </div>

      {error ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-400">
          {error}
        </p>
      ) : (
        <>
          {!hasPersonas && folderTree.length === 0 ? (
            <p className="mb-6 rounded-2xl border border-stone-200 bg-white px-5 py-4 text-sm text-stone-600 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400">
              No personas yet. Create a folder below to get organized, generate personas
              above, or run{" "}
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
            <PersonaLibrary personas={personas} folderTree={folderTree} />
          </Suspense>
        </>
      )}
    </div>
  );
}
