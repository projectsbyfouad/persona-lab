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
 * Compact session metadata row for the research chat page.
 *
 * Why: Title, description, and destructive/edit actions share one dense header
 * so the conversation pane keeps most of the viewport.
 * How: CSS grid aligns the description on the left with a fixed-width action
 * column (delete + edit description) on the right.
 */
export function SessionDetailHeader({
  sessionId,
  initialTitle,
  fallbackTitle,
  sessionTitle,
  initialDescription,
}: SessionDetailHeaderProps) {
  const actionColumnClass =
    "col-start-2 row-start-1 row-span-3 flex w-[8.75rem] shrink-0 flex-col items-stretch gap-1.5 self-start";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-0.5">
      <Link
        href="/research"
        className="col-start-1 row-start-1 text-xs font-medium text-orange-600 hover:text-orange-700 dark:text-orange-400 dark:hover:text-stone-300"
      >
        ← Back to research
      </Link>
      <div className="col-start-1 row-start-2 min-w-0">
        <SessionTitleEditor
          sessionId={sessionId}
          initialTitle={initialTitle}
          fallbackTitle={fallbackTitle}
          compact
        />
      </div>
      <SessionDescriptionEditor
        sessionId={sessionId}
        initialDescription={initialDescription}
        compact
        gridDescriptionClassName="col-start-1 row-start-3 min-w-0"
        gridActionsClassName={actionColumnClass}
        gridEditingClassName="col-span-2 col-start-1 row-start-2 row-end-4"
        actionsLeading={
          <SessionDeleteButton
            sessionId={sessionId}
            sessionTitle={sessionTitle}
            className="w-full [&_button]:w-full [&_button]:justify-center"
          />
        }
      />
    </div>
  );
}