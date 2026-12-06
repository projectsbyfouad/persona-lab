"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconPencil } from "@tabler/icons-react";
import { useRouter } from "next/navigation";

import { CharacterCounter } from "@/components/CharacterCounter";
import { useToast } from "@/components/ToastProvider";

const MAX_TITLE_LENGTH = 200;

interface SessionTitleEditorProps {
  sessionId: number;
  initialTitle: string | null;
  fallbackTitle: string;
  /** Denser layout for viewport-constrained session chat pages. */
  compact?: boolean;
  /** Optional node rendered directly after the Rename button. */
  actionsTrailing?: ReactNode;
}

/**
 * Inline session title editor with save on blur or Enter.
 *
 * Why: Researchers rename sessions as their focus shifts during a study.
 * How: Toggles between display and input; PATCHes /api/sessions/:id on save.
 */
export function SessionTitleEditor({
  sessionId,
  initialTitle,
  fallbackTitle,
  compact = false,
  actionsTrailing,
}: SessionTitleEditorProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [title, setTitle] = useState(initialTitle ?? "");
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedTitleRef = useRef(initialTitle ?? "");
  const saveInFlightRef = useRef(false);
  const cancelEditRef = useRef(false);
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;

  const displayTitle = title.trim() || fallbackTitle;

  useEffect(() => {
    if (isEditingRef.current || saveInFlightRef.current) return;
    const nextTitle = initialTitle ?? "";
    savedTitleRef.current = nextTitle;
    setTitle(nextTitle);
  }, [initialTitle]);

  async function saveTitle(nextTitle: string) {
    if (saveInFlightRef.current) return;
    const trimmed = nextTitle.trim();

    if (!trimmed) {
      setError("Session name cannot be empty.");
      setIsEditing(true);
      return;
    }

    if (trimmed === savedTitleRef.current.trim()) {
      cancelEditRef.current = true;
      setTitle(savedTitleRef.current);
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
        body: JSON.stringify({ title: trimmed }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to rename session");
      }

      const savedTitle = data.session.title ?? "";
      savedTitleRef.current = savedTitle;
      setTitle(savedTitle);
      cancelEditRef.current = true;
      setIsEditing(false);
      showToast("Session title saved.", "success");
      router.refresh();
    } catch (saveError) {
      setTitle(savedTitleRef.current);
      cancelEditRef.current = true;
      setIsEditing(false);
      setError(
        saveError instanceof Error ? saveError.message : "Something went wrong",
      );
      showToast(saveError instanceof Error ? saveError.message : "Failed to save title.", "error");
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  if (isEditing) {
    return (
      <div>
        <input
          id={`session-title-${sessionId}`}
          type="text"
          aria-label={`Session title for ${fallbackTitle}`}
          aria-describedby={`session-title-count-${sessionId}`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => {
            if (cancelEditRef.current) {
              cancelEditRef.current = false;
              return;
            }
            void saveTitle(title);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void saveTitle(title);
            }
            if (event.key === "Escape") {
              cancelEditRef.current = true;
              setError(null);
              setTitle(savedTitleRef.current);
              setIsEditing(false);
            }
          }}
          autoFocus
          disabled={isSaving}
          maxLength={MAX_TITLE_LENGTH}
          placeholder={fallbackTitle}
          className={`w-full max-w-xl rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold text-stone-900 focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-600/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100 ${
            compact ? "text-xl" : "text-3xl"
          }`}
        />
        <CharacterCounter id={`session-title-count-${sessionId}`} value={title} maxLength={MAX_TITLE_LENGTH} />
        {isSaving ? (
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Saving…</p>
        ) : null}
        {error ? <p className="mt-1 text-sm text-red-600" role="alert">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className={`flex flex-wrap items-center ${compact ? "gap-2" : "gap-3"}`}>
      <h1
        className={`font-semibold text-stone-900 dark:text-stone-100 ${
          compact ? "text-xl leading-tight" : "text-3xl"
        }`}
      >
        {displayTitle}
      </h1>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setIsEditing(true);
        }}
        disabled={isSaving}
        className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 px-3 py-1 text-xs font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-800 active:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:text-stone-300 dark:hover:border-stone-500 dark:hover:text-stone-100"
      >
        <IconPencil className="size-3.5" stroke={1.75} aria-hidden />
        {isSaving ? "Saving…" : "Rename"}
      </button>
      {actionsTrailing}
      {error ? <p className="w-full text-sm text-red-600" role="alert">{error}</p> : null}
    </div>
  );
}
