"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { SessionDeleteButton } from "@/components/SessionDeleteButton";
import type { ResearchSession } from "@/lib/types";

interface SessionListProps {
  sessions: ResearchSession[];
}

/**
 * Recent sessions sidebar with per-session delete actions.
 */
export function SessionList({ sessions }: SessionListProps) {
  const router = useRouter();

  if (sessions.length === 0) {
    return <p className="mt-3 text-sm text-stone-500">No sessions yet.</p>;
  }

  return (
    <ul className="mt-3 space-y-3">
      {sessions.map((session) => {
        const title = session.title ?? `Session ${session.id}`;

        return (
          <li
            key={session.id}
            className="rounded-xl border border-stone-200 px-4 py-3 transition hover:border-stone-300 hover:bg-stone-50"
          >
            <div className="flex items-start justify-between gap-2">
              <Link href={`/research/${session.id}`} className="min-w-0 flex-1">
                <p className="font-medium text-stone-900">{title}</p>
                <p className="mt-1 text-sm text-stone-500">
                  {session.topic ?? "No topic set"}
                </p>
              </Link>
              <SessionDeleteButton
                sessionId={session.id}
                sessionTitle={title}
                onDeleted={() => router.refresh()}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
