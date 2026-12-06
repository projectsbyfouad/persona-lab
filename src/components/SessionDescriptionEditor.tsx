"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconPencil } from "@tabler/icons-react";
import { useRouter } from "next/navigation";

import { CharacterCounter } from "@/components/CharacterCounter";
import { useToast } from "@/components/ToastProvider";

const MAX_DESCRIPTION_LENGTH = 2000;

interface SessionDescriptionEditorProps {
  sessionId: number;
  initialDescription: string | null;
  /** Denser layout for viewport-constrained session chat pages. */
  compact?: boolean;
  /** Nodes rendered above the edit button in the right action column (grid layout). */
  actionsLeading?: ReactNode;
  gridDescriptionClassName?: string;
  gridActionsClassName?: string;
  gridEditingClassName?: string;
}

/**
 * Inline session description editor with save on blur or Ctrl/Cmd+Enter.
 *
 * Why: The description frames persona conversations and synthesis; researchers
 * refine it as a study evolves without recreating the session.
 * How: Toggles between display and textarea; PATCHes /api/sessions/:id on save.
 * Grid class props let SessionDetailHeader place text and actions in one column.
 */
export function SessionDescriptionEditor({
  sessionId,
  initialDescription,
  compact = false,
  actionsLeading,
  gridDescriptionClassName,
  gridActionsClassName,
  gridEditingClassName,
}: SessionDescriptionEditorProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [description, setDescription] = useState(initialDescription ?? "");
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedDescriptionRef = useRef(initialDescription ?? "");
  const saveInFlightRef = useRef(false);
  const cancelEditRef = useRef(false);
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;

  const useGridLayout = Boolean(gridDescriptionClassName && gridActionsClassName);
  const displayDescription =
    description.trim() || "No description set for this session.";

  useEffect(() => {
    if (isEditingRef.current || saveInFlightRef.current) return;
    const nextDescription = initialDescription ?? "";
    savedDescriptionRef.current = nextDescription;
    setDescription(nextDescription);
  }, [initialDescription]);

  async function saveDescription(nextDescription: string) {
    if (saveInFlightRef.current) return;
    const trimmed = nextDescription.trim();
    if (trimmed === savedDescriptionRef.current.trim()) {
      cancelEditRef.current = true;
      setDescription(savedDescriptionRef.current);
      setIsEditing(false);
      setError(null);
      return;
    }

    saveInFlightRef.current = true;
    setIsSaving(true);
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: trimmed || null }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to update description");
      }

      const savedDescription = data.session.topic ?? "";
      savedDescriptionRef.current = savedDescription;
      setDescription(savedDescription);
      cancelEditRef.current = true;
      setIsEditing(false);
      showToast("Session description saved.", "success");
      router.refresh();
    } catch (saveError) {
      setDescription(savedDescriptionRef.current);
      cancelEditRef.current = true;
      setIsEditing(false);
      setError(
        saveError instanceof Error ? saveError.message : "Something went wrong",
      );
      showToast(
        saveError instanceof Error ? saveError.message : "Failed to save description.",
        "error",
      );
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  const editButton = (
    <button
      type="button"
      onClick={() => {
        setError(null);
        setIsEditing(true);
      }}
      disabled={isSaving}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-stone-300 px-3 py-1 text-xs font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-800 active:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:text-stone-300 dark:hover:border-stone-500 dark:hover:text-stone-100 ${
        useGridLayout ? "w-full" : ""
      }`}
    >
      <IconPencil className="size-3.5" stroke={1.75} aria-hidden />
      {isSaving
        ? "Saving…"
        : description.trim()
          ? "Edit description"
          : "Add description"}
    </button>
  );

  if (isEditing) {
    return (
      <div className={useGridLayout ? gridEditingClassName : compact ? "mt-1" : "mt-2"}>
        <label htmlFor={`session-description-${sessionId}`} className="sr-only">
          Session description
        </label>
        <textarea
          id={`session-description-${sessionId}`}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          onBlur={() => {
            if (cancelEditRef.current) {
              cancelEditRef.current = false;
              return;
            }
            void saveDescription(description);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void saveDescription(description);
            }
            if (event.key === "Escape") {
              cancelEditRef.current = true;
              setError(null);
              setDescription(savedDescriptionRef.current);
              setIsEditing(false);
            }
          }}
          autoFocus
          disabled={isSaving}
          rows={compact ? 2 : 3}
          maxLength={MAX_DESCRIPTION_LENGTH}
          aria-describedby={`session-description-count-${sessionId}`}
          placeholder="Subscription pricing for a productivity app"
          className="w-full max-w-2xl rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm leading-5 text-stone-900 focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-600/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
        />
        <CharacterCounter
          id={`session-description-count-${sessionId}`}
          value={description}
          maxLength={MAX_DESCRIPTION_LENGTH}
        />
        <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
          {isSaving ? "Saving… · " : ""}Ctrl+Enter to save · Escape to cancel
        </p>
        {error ? (
          <p className="mt-1 text-sm text-red-600" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  if (useGridLayout) {
    return (
      <>
        <p
          className={`${gridDescriptionClassName} line-clamp-2 ${
            compact ? "text-xs leading-5" : "text-sm leading-6"
          } ${
            description.trim()
              ? "text-stone-600 dark:text-stone-400"
              : "italic text-stone-400 dark:text-stone-400"
          }`}
          title={displayDescription}
        >
          {displayDescription}
        </p>
        <div className={gridActionsClassName}>
          {actionsLeading}
          {editButton}
        </div>
        {error ? (
          <p className="col-span-2 text-sm text-red-600" role="alert">
            {error}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-2 ${
        compact ? "mt-0.5" : "mt-2 items-start gap-3"
      }`}
    >
      <p
        className={`min-w-0 ${
          compact ? "truncate text-xs leading-5" : "max-w-2xl text-sm leading-6"
        } ${
          description.trim()
            ? "text-stone-600 dark:text-stone-400"
            : "italic text-stone-400 dark:text-stone-400"
        }`}
        title={displayDescription}
      >
        {displayDescription}
      </p>
      {editButton}
      {error ? (
        <p className="w-full text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}