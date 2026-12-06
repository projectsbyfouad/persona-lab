"use client";

import Link from "next/link";

import { SessionDeleteButton } from "@/components/SessionDeleteButton";
import { SessionDescriptionEditor } from "@/components/SessionDescriptionEditor";
import { SessionTitleEditor } from "@/components/SessionTitleEditor";

interface SessionDetailHeaderProps {
  sessionId: number;
  initialTitle: string | null;
  fallbackTitle: string;
  sessionTitle: string;
  initialDescription: string | null;
}

/**
 * Compact session metadata header for the research chat page.
 *
 * Why: Title, description, and inline actions share one dense header
 * so the conversation pane keeps most of the viewport.
 * How: Stacks the back link, title row (with Rename and Delete inline), and
 * description row (with Add/Edit description inline).
 */
export function SessionDetailHeader({
  sessionId,
  initialTitle,
  fallbackTitle,
  sessionTitle,
  initialDescription,
}: SessionDetailHeaderProps) {
  return (
    <div className="space-y-0.5">
      <Link
        href="/research"
        className="inline-block text-xs font-medium text-orange-600 hover:text-orange-700 dark:text-orange-400 dark:hover:text-stone-300"
      >
        ← Back to research
      </Link>
      <SessionTitleEditor
        sessionId={sessionId}
        initialTitle={initialTitle}
        fallbackTitle={fallbackTitle}
        compact
        actionsTrailing={
          <SessionDeleteButton
            sessionId={sessionId}
            sessionTitle={sessionTitle}
          />
        }
      />
      <SessionDescriptionEditor
        sessionId={sessionId}
        initialDescription={initialDescription}
        compact
      />
    </div>
  );
}