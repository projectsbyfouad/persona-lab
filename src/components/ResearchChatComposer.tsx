"use client";

import { IconSend } from "@tabler/icons-react";

import { CharacterCounter } from "@/components/CharacterCounter";
import { LoadingSpinner } from "@/components/LoadingSpinner";
import type { PersonaWithAttributes } from "@/lib/types";

const MAX_MESSAGE_LENGTH = 4000;

export interface ResearchChatSendPayload {
  personaIds: number[];
  threadRootId?: number | null;
}

interface ResearchChatComposerProps {
  mode: "channel" | "thread";
  personas: PersonaWithAttributes[];
  threadPersona?: PersonaWithAttributes;
  threadRootId?: number | null;
  input: string;
  onInputChange: (value: string) => void;
  isSending: boolean;
  error: string | null;
  elapsedMs: number | null;
  pendingPersonaCount: number;
  onSend: (payload: ResearchChatSendPayload) => void;
}

/**
 * Channel composer messages everyone; thread composer targets one persona branch.
 */
export function ResearchChatComposer({
  mode,
  personas,
  threadPersona,
  threadRootId,
  input,
  onInputChange,
  isSending,
  error,
  elapsedMs,
  pendingPersonaCount,
  onSend,
}: ResearchChatComposerProps) {
  const targetPersonaIds =
    mode === "thread"
      ? threadPersona
        ? [threadPersona.id]
        : []
      : personas.map((persona) => persona.id);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.trim() || isSending || targetPersonaIds.length === 0) {
      return;
    }
    onSend({
      personaIds: targetPersonaIds,
      threadRootId:
        mode === "thread" && threadRootId != null ? threadRootId : null,
    });
  }

  const submitLabel = isSending
    ? "Waiting for reply…"
    : mode === "thread"
      ? `Reply to ${threadPersona?.name ?? "persona"}`
      : personas.length === 1
        ? `Message ${personas[0]?.name ?? "persona"}`
        : `Message all ${personas.length} personas`;

  const placeholder =
    mode === "thread"
      ? threadPersona
        ? `Reply to ${threadPersona.name} in this thread…`
        : "Type your reply…"
      : personas.length === 1
        ? `Message ${personas[0]?.name ?? "the persona"}…`
        : `Message everyone in this session…`;

  return (
    <form
      onSubmit={handleSubmit}
      className="border-t border-stone-100 p-5 dark:border-stone-800"
    >
      <p className="mb-2 text-xs text-stone-500 dark:text-stone-400">
        {mode === "thread"
          ? "Only this persona sees messages in the thread."
          : "Your message appears in the channel and each persona replies below it."}
      </p>

      <label htmlFor="research-question" className="sr-only">
        {mode === "thread"
          ? `Thread reply to ${threadPersona?.name ?? "persona"}`
          : "Message for everyone in the session"}
      </label>
      <textarea
        id="research-question"
        value={input}
        onChange={(event) => onInputChange(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        rows={3}
        maxLength={MAX_MESSAGE_LENGTH}
        aria-describedby="chat-shortcut-hint chat-message-count"
        placeholder={placeholder}
        disabled={isSending}
        className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-900 focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-600/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
      />
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        <p
          id="chat-shortcut-hint"
          className="text-xs text-stone-400 dark:text-stone-500"
        >
          Press <kbd className="font-sans font-medium">Enter</kbd> to send ·{" "}
          <kbd className="font-sans font-medium">Shift + Enter</kbd> for a new
          line
        </p>
        <CharacterCounter
          id="chat-message-count"
          value={input}
          maxLength={MAX_MESSAGE_LENGTH}
        />
      </div>
      {error ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
          {input.trim() ? (
            <span className="text-xs text-stone-500 dark:text-stone-400">
              Your message is ready to retry.
            </span>
          ) : null}
        </div>
      ) : null}
      <button
        type="submit"
        disabled={isSending || !input.trim() || targetPersonaIds.length === 0}
        className="mt-3 inline-flex items-center gap-2 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-700 active:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-400 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 dark:disabled:bg-stone-600"
      >
        {isSending ? (
          <>
            <LoadingSpinner label="Waiting for persona reply" />
            <span>{submitLabel}</span>
          </>
        ) : (
          <>
            <IconSend className="size-4" stroke={1.75} aria-hidden />
            {error ? "Retry send" : submitLabel}
          </>
        )}
      </button>
      {isSending ? (
        <p
          aria-live="off"
          className="mt-2 text-xs text-stone-600 dark:text-stone-400"
        >
          Waiting for {pendingPersonaCount} persona
          {pendingPersonaCount === 1 ? "" : "s"} · elapsed{" "}
          {elapsedMs == null ? "…" : formatElapsed(elapsedMs)}
        </p>
      ) : null}
    </form>
  );
}

function formatElapsed(milliseconds: number): string {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}