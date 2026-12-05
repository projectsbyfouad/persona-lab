"use client";

import { useEffect, useRef, useState } from "react";
import { IconPencil } from "@tabler/icons-react";
import { useRouter } from "next/navigation";

import { CharacterCounter } from "@/components/CharacterCounter";
import { useToast } from "@/components/ToastProvider";

const MAX_TOPIC_LENGTH = 2000;

interface SessionTopicEditorProps {
  sessionId: number;
  initialTopic: string | null;
  /** Denser layout for viewport-constrained session chat pages. */
  compact?: boolean;
}

/**
 * Inline research topic editor with save on blur or Ctrl/Cmd+Enter.
 *
 * Why: The topic frames persona conversations and synthesis; researchers refine
 * it as a study evolves without recreating the session.
 * How: Toggles between display and textarea; PATCHes /api/sessions/:id on save.
 */
export function SessionTopicEditor({
  sessionId,
  initialTopic,
  compact = false,
}: SessionTopicEditorProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [topic, setTopic] = useState(initialTopic ?? "");
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedTopicRef = useRef(initialTopic ?? "");
  const saveInFlightRef = useRef(false);
  const cancelEditRef = useRef(false);
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;

  const displayTopic = topic.trim() || "No topic set for this session.";

  useEffect(() => {
    if (isEditingRef.current || saveInFlightRef.current) return;
    const nextTopic = initialTopic ?? "";
    savedTopicRef.current = nextTopic;
    setTopic(nextTopic);
  }, [initialTopic]);

  async function saveTopic(nextTopic: string) {
    if (saveInFlightRef.current) return;
    const trimmed = nextTopic.trim();
    if (trimmed === savedTopicRef.current.trim()) {
      cancelEditRef.current = true;
      setTopic(savedTopicRef.current);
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
        throw new Error(data.error ?? "Failed to update topic");
      }

      const savedTopic = data.session.topic ?? "";
      savedTopicRef.current = savedTopic;
      setTopic(savedTopic);
      cancelEditRef.current = true;
      setIsEditing(false);
      showToast("Research topic saved.", "success");
      router.refresh();
    } catch (saveError) {
      setTopic(savedTopicRef.current);
      cancelEditRef.current = true;
      setIsEditing(false);
      setError(
        saveError instanceof Error ? saveError.message : "Something went wrong",
      );
      showToast(saveError instanceof Error ? saveError.message : "Failed to save topic.", "error");
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  if (isEditing) {
    return (
      <div className={compact ? "mt-1" : "mt-2"}>
        <label htmlFor={`session-topic-${sessionId}`} className="sr-only">
          Research topic
        </label>
        <textarea
          id={`session-topic-${sessionId}`}
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          onBlur={() => {
            if (cancelEditRef.current) {
              cancelEditRef.current = false;
              return;
            }
            void saveTopic(topic);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void saveTopic(topic);
            }
            if (event.key === "Escape") {
              cancelEditRef.current = true;
              setError(null);
              setTopic(savedTopicRef.current);
              setIsEditing(false);
            }
          }}
          autoFocus
          disabled={isSaving}
          rows={compact ? 2 : 3}
          maxLength={MAX_TOPIC_LENGTH}
          aria-describedby={`session-topic-count-${sessionId}`}
          placeholder="Subscription pricing for a productivity app"
          className="w-full max-w-2xl rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm leading-6 text-stone-900 focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-600/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
        />
        <CharacterCounter id={`session-topic-count-${sessionId}`} value={topic} maxLength={MAX_TOPIC_LENGTH} />
        <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
          {isSaving ? "Saving… · " : ""}Ctrl+Enter to save · Escape to cancel
        </p>
        {error ? <p className="mt-1 text-sm text-red-600" role="alert">{error}</p> : null}
      </div>
    );
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-2 ${
        compact ? "mt-0.5" : "mt-2 items-start gap-3"
      }`}
    >
      <p
        className={`min-w-0 flex-1 ${
          compact ? "truncate text-xs leading-5" : "max-w-2xl text-sm leading-6"
        } ${
          topic.trim() ? "text-stone-600 dark:text-stone-400" : "text-stone-400 italic dark:text-stone-500"
        }`}
        title={displayTopic}
      >
        {displayTopic}
      </p>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setIsEditing(true);
        }}
        disabled={isSaving}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-stone-300 px-3 py-1 text-xs font-medium text-stone-600 transition hover:border-stone-400 hover:text-stone-800 active:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:text-stone-400 dark:hover:border-stone-500 dark:hover:text-stone-200"
      >
        <IconPencil className="size-3.5" stroke={1.75} aria-hidden />
        {isSaving ? "Saving…" : topic.trim() ? "Edit topic" : "Add topic"}
      </button>
      {error ? <p className="w-full text-sm text-red-600" role="alert">{error}</p> : null}
    </div>
  );
}
