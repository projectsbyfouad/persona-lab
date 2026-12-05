"use client";

import { IconHistory, IconPlus } from "@tabler/icons-react";
import { SessionList } from "@/components/SessionList";
import { SessionSetup } from "@/components/SessionSetup";
import { useUrlSyncedTab } from "@/hooks/use-url-synced-tab";
import { handleTabListKeyDown } from "@/lib/tab-keyboard";
import type { PersonaFolderTreeNode, PersonaWithAttributes, ResearchSession } from "@/lib/types";

type ResearchHubMode = "new" | "recent";

const HUB_MODES: readonly ResearchHubMode[] = ["new", "recent"];

interface ResearchHubProps {
  personas: PersonaWithAttributes[];
  folderTree: PersonaFolderTreeNode[];
  sessions: ResearchSession[];
}

/**
 * Research landing with tabbed navigation between starting a new session
 * and browsing recent sessions — mirrors the tab pattern on session detail.
 */
export function ResearchHub({ personas, folderTree, sessions }: ResearchHubProps) {
  const [mode, setMode] = useUrlSyncedTab(HUB_MODES, "new");
  const activeModeIndex = HUB_MODES.indexOf(mode);

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Research hub"
        onKeyDown={(event) =>
          handleTabListKeyDown(event, HUB_MODES, activeModeIndex, setMode)
        }
        className="flex gap-1 border-b border-stone-200 dark:border-stone-700"
      >
        <button
          type="button"
          role="tab"
          tabIndex={mode === "new" ? 0 : -1}
          aria-selected={mode === "new"}
          aria-controls="research-hub-new"
          id="research-tab-new"
          onClick={() => setMode("new")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-5 py-3 text-sm font-medium transition ${
            mode === "new"
              ? "border-orange-600 text-orange-800 dark:text-orange-300"
              : "border-transparent text-stone-500 hover:border-stone-200 hover:text-stone-700 dark:text-stone-400 dark:hover:border-stone-600 dark:hover:text-stone-200"
          }`}
        >
          <IconPlus className="size-4" stroke={1.75} aria-hidden />
          New session
        </button>
        <button
          type="button"
          role="tab"
          tabIndex={mode === "recent" ? 0 : -1}
          aria-selected={mode === "recent"}
          aria-controls="research-hub-recent"
          id="research-tab-recent"
          onClick={() => setMode("recent")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-5 py-3 text-sm font-medium transition ${
            mode === "recent"
              ? "border-orange-600 text-orange-800 dark:text-orange-300"
              : "border-transparent text-stone-500 hover:border-stone-200 hover:text-stone-700 dark:text-stone-400 dark:hover:border-stone-600 dark:hover:text-stone-200"
          }`}
        >
          <IconHistory className="size-4" stroke={1.75} aria-hidden />
          Recent sessions
        </button>
      </div>

      {mode === "new" ? (
        <div
          role="tabpanel"
          id="research-hub-new"
          aria-labelledby="research-tab-new"
        >
          <SessionSetup personas={personas} folderTree={folderTree} />
        </div>
      ) : (
        <div
          role="tabpanel"
          id="research-hub-recent"
          aria-labelledby="research-tab-recent"
          className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-700 dark:bg-stone-900"
        >
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Recent sessions
          </h2>
          <SessionList sessions={sessions} />
        </div>
      )}
    </div>
  );
}
