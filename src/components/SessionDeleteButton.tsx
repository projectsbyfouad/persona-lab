"use client";

import { IconTrash } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/components/ToastProvider";

interface SessionDeleteButtonProps {
  sessionId: number;
  sessionTitle: string;
  /** Called after a successful delete instead of redirecting. */
  onDeleted?: () => void;
  /** Where to navigate after delete (default: /research). Ignored when onDeleted is set. */
  redirectTo?: string;
  className?: string;
}

/**
 * Delete a research session with a confirmation modal.
 *
 * Why: Session deletion is destructive; confirm before removing history.
 * How: DELETE /api/sessions/:id, then redirect or call onDeleted.
 */
export function SessionDeleteButton({
  sessionId,
  sessionTitle,
  onDeleted,
  redirectTo = "/research",
  className,
}: SessionDeleteButtonProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setIsDeleting(true);
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}`, {
        method: "DELETE",
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to delete session");
      }

      setIsDialogOpen(false);
      showToast(`Deleted "${sessionTitle}".`, "success");

      if (onDeleted) {
        onDeleted();
      } else {
        router.push(redirectTo);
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
        Delete
      </button>
      {error && !isDialogOpen ? (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        isOpen={isDialogOpen}
        title="Delete session?"
        description={`Permanently delete "${sessionTitle}", including its conversation messages, synthesis reports, and persona links? The persona profiles themselves remain in the library. This cannot be undone.`}
        confirmLabel="Delete session"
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
