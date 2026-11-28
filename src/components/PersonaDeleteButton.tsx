"use client";

import { IconTrash } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/components/ToastProvider";

interface PersonaDeleteButtonProps {
  personaId: number;
  personaName: string;
  /** Called after a successful delete instead of refreshing the page. */
  onDeleted?: () => void;
  className?: string;
}

/**
 * Delete a persona from the library with a confirmation modal.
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
  const { showToast } = useToast();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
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

      setIsDialogOpen(false);
      const affectedSessions =
        typeof data.affectedSessions === "number" ? data.affectedSessions : 0;
      showToast(
        affectedSessions > 0
          ? `Removed "${personaName}" from the library. They remain available in ${affectedSessions} existing ${affectedSessions === 1 ? "session" : "sessions"}; history is preserved.`
          : `Deleted "${personaName}" from the library.`,
        "success",
      );

      if (onDeleted) {
        onDeleted();
      } else {
        router.refresh();
      }
    } catch (deleteError) {
      const message =
        deleteError instanceof Error
          ? deleteError.message
          : "Something went wrong";
      setError(message);
      showToast(message, "error");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setIsDialogOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-full border border-red-200 px-3 py-1 text-xs font-medium text-red-600 transition hover:border-red-300 hover:bg-red-50 active:bg-red-100 dark:border-red-800 dark:text-red-400 dark:hover:border-red-700 dark:hover:bg-red-950/50"
      >
        <IconTrash className="size-3.5" stroke={1.75} aria-hidden />
        Delete persona
      </button>
      {error && !isDialogOpen ? (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        isOpen={isDialogOpen}
        title="Delete persona?"
        description={`Remove "${personaName}" from the library? Existing research sessions that use this persona will keep them and their history; this only removes them from the library and new-session selection.`}
        confirmLabel="Delete persona"
        isConfirming={isDeleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => {
          if (!isDeleting) {
            setIsDialogOpen(false);
            setError(null);
          }
        }}
      />
    </div>
  );
}
