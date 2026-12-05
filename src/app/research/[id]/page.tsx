import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AddSessionPersonas } from "@/components/AddSessionPersonas";
import { ResearchChat } from "@/components/ResearchChat";
import { SessionDetailHeader } from "@/components/SessionDetailHeader";
import { buildFolderTree, listFolders } from "@/lib/folders";
import { listPersonas, getPersonasByIds } from "@/lib/personas";
import { getSessionById } from "@/lib/sessions";
import { listSynthesisReports } from "@/lib/synthesis";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const sessionId = Number(id);

  if (Number.isNaN(sessionId)) {
    return { title: "Session — Persona Lab" };
  }

  try {
    const session = await getSessionById(sessionId);
    if (!session) {
      return { title: "Session — Persona Lab" };
    }

    const title = session.title ?? `Session ${session.id}`;
    return {
      title: `${title} — Persona Lab`,
      description: session.topic ?? "Research session with synthetic personas",
    };
  } catch {
    return { title: "Session — Persona Lab" };
  }
}

export default async function ResearchSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const sessionId = Number(id);

  if (Number.isNaN(sessionId)) {
    notFound();
  }

  let session = null;

  try {
    session = await getSessionById(sessionId);
  } catch (loadError) {
    console.error("Failed to load research session:", loadError);
    return (
      <div className="mx-auto max-w-6xl px-6 py-10">
        <p className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-400">
          Could not load session. Check DATABASE_URL.
        </p>
      </div>
    );
  }

  if (!session) {
    notFound();
  }

  const personas = await getPersonasByIds(session.persona_ids);
  const synthesisReports = await listSynthesisReports(session.id);
  const [allPersonas, folders] = await Promise.all([
    listPersonas(),
    listFolders(),
  ]);
  const folderTree = buildFolderTree(folders);
  const sessionTitle = session.title ?? `Session ${session.id}`;
  const personaKey = session.persona_ids.join(",");

  return (
    <div className="mx-auto grid h-[calc(100dvh-4.5rem)] max-w-6xl grid-rows-[auto_minmax(0,1fr)] gap-1 overflow-hidden px-6 py-2">
      <div className="custom-scrollbar min-h-0 max-h-[min(5.5rem,17vh)] shrink-0 space-y-0.5 overflow-y-auto">
        <SessionDetailHeader
          sessionId={session.id}
          initialTitle={session.title}
          fallbackTitle={`Session ${session.id}`}
          sessionTitle={sessionTitle}
          initialDescription={session.topic}
        />

        <AddSessionPersonas
          sessionId={session.id}
          allPersonas={allPersonas}
          existingPersonaIds={session.persona_ids}
          folderTree={folderTree}
        />
      </div>

      <Suspense fallback={null}>
        <ResearchChat
          key={personaKey}
          sessionId={session.id}
          personas={personas}
          initialMessages={session.messages}
          initialSynthesisReports={synthesisReports}
        />
      </Suspense>
    </div>
  );
}
