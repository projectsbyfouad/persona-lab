"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { SessionDeleteButton } from "@/components/SessionDeleteButton";
import type { ResearchSession } from "@/lib/types";

interface SessionListProps {
  sessions: ResearchSession[];
}

/**
 * Recent sessions sidebar with per-session delete actions and active route highlighting.
 */
export function SessionList({ sessions }: SessionListProps) {
  const router = useRouter();
  const pathname = usePathname();

  if (sessions.length === 0) {
    return <p className="mt-3 text-sm text-stone-500 dark:text-stone-400">No sessions yet.</p>;
  }

  return (
    <ul className="custom-scrollbar mt-3 max-h-[32rem] space-y-3 overflow-y-auto">
      {sessions.map((session) => {
        const title = session.title ?? `Session ${session.id}`;
        const href = `/research/${session.id}`;
        const isActive = pathname === href;

        return (
          <li
            key={session.id}
            className={`rounded-xl border px-4 py-3 transition ${
              isActive
                ? "border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40"
                : "border-stone-200 hover:border-stone-300 hover:bg-stone-50 dark:border-stone-700 dark:hover:border-stone-600 dark:hover:bg-stone-800"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <Link
                href={href}
                aria-current={isActive ? "page" : undefined}
                className="min-w-0 flex-1 transition hover:opacity-90"
              >
                <p
                  className={`font-medium ${
                    isActive
                      ? "text-amber-900 dark:text-amber-200"
                      : "text-stone-900 dark:text-stone-100"
                  }`}
                >
                  {title}
                </p>
                <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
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
