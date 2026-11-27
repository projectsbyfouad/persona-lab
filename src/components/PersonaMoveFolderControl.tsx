"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { PersonaFolderPicker } from "@/components/PersonaFolderPicker";
import { LoadingSpinner } from "@/components/LoadingSpinner";
import { useToast } from "@/components/ToastProvider";
import type { PersonaFolderTreeNode } from "@/lib/types";

interface PersonaMoveFolderControlProps {
  personaId: number;
  personaName: string;
  currentFolderId: number | null;
  folderTree: PersonaFolderTreeNode[];
  /** Called after a successful move instead of refreshing the page. */
  onMoved?: () => void;
}

/**
 * Move an existing persona into a folder or back to unfiled.
 *
 * Why: Cohorts are often reorganized after bulk generation.
 * How: PATCH /api/personas/:id with folderId, then refresh or call onMoved.
 */
export function PersonaMoveFolderControl({
  personaId,
  personaName,
  currentFolderId,
  folderTree,
  onMoved,
}: PersonaMoveFolderControlProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [selectedFolderId, setSelectedFolderId] = useState<number | null>(
    currentFolderId,
  );
  const [isMoving, setIsMoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    setSelectedFolderId(currentFolderId);
    setSuccessMessage(null);
    setError(null);
  }, [personaId, currentFolderId]);

  const hasChange = selectedFolderId !== currentFolderId;

  async function handleMove() {
    if (!hasChange || isMoving) {
      return;
    }

    setIsMoving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const response = await fetch(`/api/personas/${personaId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folderId: selectedFolderId }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to move persona");
      }

      setSuccessMessage(`Moved "${personaName}" successfully.`);

      if (onMoved) {
        onMoved();
      } else {
        router.refresh();
      }
    } catch (moveError) {
      const message = moveError instanceof Error ? moveError.message : "Something went wrong";
      setError(message);
      showToast(message, "error");
    } finally {
      setIsMoving(false);
    }
  }

  return (
    <div>
      <PersonaFolderPicker
        id={`move-persona-${personaId}`}
        tree={folderTree}
        value={selectedFolderId}
        onChange={setSelectedFolderId}
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleMove()}
          disabled={!hasChange || isMoving}
          className="rounded-full bg-stone-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 dark:disabled:bg-stone-600"
        >
          {isMoving ? <><LoadingSpinner label="Moving persona" /> <span className="ml-2">Moving…</span></> : error ? "Retry move" : "Move to folder"}
        </button>
        {hasChange ? (
          <button
            type="button"
            onClick={() => setSelectedFolderId(currentFolderId)}
            disabled={isMoving}
            className="rounded-full border border-stone-300 px-3 py-2 text-xs font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-800 disabled:cursor-not-allowed dark:border-stone-600 dark:text-stone-400 dark:hover:border-stone-500 dark:hover:text-stone-200"
          >
            Reset
          </button>
        ) : null}
      </div>
      {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
      {successMessage ? (
        <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">{successMessage}</p>
      ) : null}
    </div>
  );
}
