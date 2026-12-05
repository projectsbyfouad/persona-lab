"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { SessionDeleteButton } from "@/components/SessionDeleteButton";
import { formatDateTime } from "@/lib/date-format";
import type { ResearchSession } from "@/lib/types";

const PAGE_SIZE = 15;

interface SessionListProps {
  sessions: ResearchSession[];
}

/**
 * Recent sessions list with search, pagination, per-session delete actions,
 * and active route highlighting.
 */
export function SessionList({ sessions }: SessionListProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const filteredSessions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return sessions;
    }

    return sessions.filter((session) => {
      const title = (session.title ?? `Session ${session.id}`).toLowerCase();
      const topic = (session.topic ?? "").toLowerCase();
      return title.includes(query) || topic.includes(query);
    });
  }, [sessions, searchQuery]);

  if (sessions.length === 0) {
    return (
      <div className="mt-3 rounded-xl border border-dashed border-stone-300 px-4 py-5 text-sm dark:border-stone-600">
        <p className="font-medium text-stone-700 dark:text-stone-300">No research sessions yet.</p>
        <p className="mt-1 text-stone-500 dark:text-stone-400">Start a new session from the New session tab to see it here.</p>
      </div>
    );
  }

  const visibleSessions = filteredSessions.slice(0, visibleCount);
  const hasMore = visibleCount < filteredSessions.length;

  return (
    <div className="mt-3 space-y-3">
      <label className="block text-sm">
        <span className="sr-only">Search sessions</span>
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => {
            setSearchQuery(event.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          placeholder="Search sessions by title or description…"
          className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
        />
      </label>

      {filteredSessions.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-stone-400">
          No sessions match &ldquo;{searchQuery.trim()}&rdquo;.
        </p>
      ) : (
        <>
          <ul className="custom-scrollbar max-h-[min(32rem,65dvh)] space-y-3 overflow-y-auto">
            {visibleSessions.map((session) => {
              const title = session.title ?? `Session ${session.id}`;
              const href = `/research/${session.id}`;
              const isActive = pathname === href;

              return (
                <li
                  key={session.id}
                  className={`rounded-xl border px-4 py-3 transition ${
                    isActive
                      ? "border-orange-300 bg-orange-50 dark:border-orange-700 dark:bg-orange-950/40"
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
                            ? "text-orange-900 dark:text-orange-200"
                            : "text-stone-900 dark:text-stone-100"
                        }`}
                      >
                        {title}
                      </p>
                      <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
                        {session.topic ?? "No description set"}
                      </p>
                      <p className="mt-2 text-xs text-stone-400 dark:text-stone-500">
                        Created {formatDateTime(session.created_at)} · Last activity {formatDateTime(session.updated_at)} · {session.persona_count ?? 0} {session.persona_count === 1 ? "persona" : "personas"}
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

          {hasMore ? (
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              className="rounded-full border border-stone-300 px-4 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-stone-600 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              Show more ({filteredSessions.length - visibleCount} remaining)
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
