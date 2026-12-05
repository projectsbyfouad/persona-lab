import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AddSessionPersonas } from "@/components/AddSessionPersonas";
import { ResearchChat } from "@/components/ResearchChat";
import { SessionDeleteButton } from "@/components/SessionDeleteButton";
import { SessionTitleEditor } from "@/components/SessionTitleEditor";
import { SessionTopicEditor } from "@/components/SessionTopicEditor";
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
    <div className="mx-auto grid h-[calc(100dvh-4.5rem)] max-w-6xl grid-rows-[auto_auto_minmax(0,1fr)] gap-6 overflow-hidden px-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            href="/research"
            className="text-sm font-medium text-orange-600 hover:text-orange-700 dark:text-orange-400 dark:hover:text-stone-300"
          >
            ← Back to research
          </Link>
          <div className="mt-2">
            <SessionTitleEditor
              sessionId={session.id}
              initialTitle={session.title}
              fallbackTitle={`Session ${session.id}`}
            />
          </div>
          <SessionTopicEditor
            sessionId={session.id}
            initialTopic={session.topic}
          />
        </div>
        <SessionDeleteButton
          sessionId={session.id}
          sessionTitle={sessionTitle}
        />
      </div>

      <AddSessionPersonas
        sessionId={session.id}
        allPersonas={allPersonas}
        existingPersonaIds={session.persona_ids}
        folderTree={folderTree}
      />

      <ResearchChat
        key={personaKey}
        sessionId={session.id}
        personas={personas}
        initialMessages={session.messages}
        initialSynthesisReports={synthesisReports}
      />
    </div>
  );
}
