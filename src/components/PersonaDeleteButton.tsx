"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

interface PersonaDeleteButtonProps {
  personaId: number;
  personaName: string;
  /** Called after a successful delete instead of refreshing the page. */
  onDeleted?: () => void;
  className?: string;
}

/**
 * Delete a persona from the library with a confirmation step.
 *
 * Why: Persona removal is destructive for future research; confirm before hiding
 * the profile from the library (soft delete via is_active).
 * How: DELETE /api/personas/:id, then refresh or call onDeleted.
 */
export function PersonaDeleteButton({
  personaId,
  personaName,
  onDeleted,
  className,
}: PersonaDeleteButtonProps) {
  const router = useRouter();
  const [isConfirming, setIsConfirming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setIsDeleting(true);
    setError(null);

    try {
      const response = await fetch(`/api/personas/${personaId}`, {
        method: "DELETE",
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to delete persona");
      }

      if (onDeleted) {
        onDeleted();
      } else {
        router.refresh();
      }
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Something went wrong",
      );
      setIsConfirming(false);
    } finally {
      setIsDeleting(false);
    }
  }

  if (isConfirming) {
    return (
      <div className={className}>
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Delete &ldquo;{personaName}&rdquo;? They will be removed from the
          library but past session history is preserved.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={isDeleting}
            className="rounded-full bg-red-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-red-400"
          >
            {isDeleting ? "Deleting..." : "Confirm delete"}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsConfirming(false);
              setError(null);
            }}
            disabled={isDeleting}
            className="rounded-full border border-stone-300 px-3 py-1 text-xs font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-800 disabled:cursor-not-allowed dark:border-stone-600 dark:text-stone-400 dark:hover:border-stone-500 dark:hover:text-stone-200"
          >
            Cancel
          </button>
        </div>
        {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setIsConfirming(true)}
        className="rounded-full border border-red-200 px-3 py-1 text-xs font-medium text-red-600 transition hover:border-red-300 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:border-red-700 dark:hover:bg-red-950/50"
      >
        Delete persona
      </button>
    </div>
  );
}
