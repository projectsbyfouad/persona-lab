"use client";

import { IconSend } from "@tabler/icons-react";
import { useState } from "react";

import { CharacterCounter } from "@/components/CharacterCounter";
import { LoadingSpinner } from "@/components/LoadingSpinner";
import type { PersonaWithAttributes } from "@/lib/types";

const MAX_MESSAGE_LENGTH = 4000;

interface ResearchChatComposerProps {
  personas: PersonaWithAttributes[];
  activePersona: PersonaWithAttributes | undefined;
  input: string;
  onInputChange: (value: string) => void;
  isSending: boolean;
  error: string | null;
  elapsedMs: number | null;
  onSend: (targetPersonaIds: number[]) => void;
}

/**
 * Chat message composer supporting both single-persona replies and multi-persona
 * broadcast turns ("Send to selected personas").
 */
export function ResearchChatComposer({
  personas,
  activePersona,
  input,
  onInputChange,
  isSending,
  error,
  elapsedMs,
  onSend,
}: ResearchChatComposerProps) {
  const [multiSendEnabled, setMultiSendEnabled] = useState(false);
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<number[]>(
    [],
  );

  function toggleMultiSend() {
    setMultiSendEnabled((enabled) => {
      const next = !enabled;
      if (next && selectedRecipientIds.length === 0 && activePersona) {
        setSelectedRecipientIds([activePersona.id]);
      }
      return next;
    });
  }

  function toggleRecipient(personaId: number) {
    setSelectedRecipientIds((current) =>
      current.includes(personaId)
        ? current.filter((id) => id !== personaId)
        : [...current, personaId],
    );
  }

  const targetPersonaIds = multiSendEnabled
    ? selectedRecipientIds
    : activePersona
      ? [activePersona.id]
      : [];

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.trim() || isSending || targetPersonaIds.length === 0) {
      return;
    }
    onSend(targetPersonaIds);
  }

  const submitLabel = isSending
    ? "Waiting for reply…"
    : multiSendEnabled
      ? `Send to ${targetPersonaIds.length} selected ${targetPersonaIds.length === 1 ? "persona" : "personas"}`
      : `Send to ${activePersona?.name ?? "persona"}`;
  const disabledReason = !input.trim()
    ? "Enter a message to send."
    : targetPersonaIds.length === 0
      ? "Select at least one persona to receive this message."
      : null;

  return (
    <form
      onSubmit={handleSubmit}
      className="border-t border-stone-100 p-5 dark:border-stone-800"
    >
      {personas.length > 1 ? (
        <div className="mb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={toggleMultiSend}
              aria-pressed={multiSendEnabled}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                multiSendEnabled
                  ? "border-orange-400 bg-orange-50 text-orange-900 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200"
                  : "border-stone-300 text-stone-600 hover:border-stone-400 hover:text-stone-900 dark:border-stone-600 dark:text-stone-400 dark:hover:text-stone-200"
              }`}
            >
              {multiSendEnabled
                ? "Sending to multiple personas"
                : "Send to multiple personas…"}
            </button>

            {multiSendEnabled ? (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedRecipientIds(personas.map((p) => p.id))
                  }
                  className="font-medium text-orange-700 hover:underline dark:text-orange-400"
                >
                  Select all ({personas.length})
                </button>
                <span className="text-stone-300 dark:text-stone-600">·</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedRecipientIds(
                      activePersona ? [activePersona.id] : [],
                    )
                  }
                  className="text-stone-500 hover:underline dark:text-stone-400"
                >
                  Only current
                </button>
              </div>
            ) : null}
          </div>

          {multiSendEnabled ? (
            <div
              role="group"
              aria-label="Select personas to receive this message"
              className="mt-2.5 flex flex-wrap gap-1.5"
            >
              {personas.map((persona) => {
                const isChecked = selectedRecipientIds.includes(persona.id);

                return (
                  <label
                    key={persona.id}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                      isChecked
                        ? "border-orange-400 bg-orange-50 text-orange-900 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200"
                        : "border-stone-200 bg-stone-50 text-stone-600 hover:border-stone-300 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-400"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleRecipient(persona.id)}
                      disabled={isSending}
                      className="size-3.5 accent-orange-600"
                    />
                    <span>{persona.name}</span>
                  </label>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      <label htmlFor="research-question" className="sr-only">
        Message for{" "}
        {multiSendEnabled
          ? "selected personas"
          : (activePersona?.name ?? "persona")}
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
        placeholder={
          multiSendEnabled
            ? `Message ${targetPersonaIds.length} selected ${targetPersonaIds.length === 1 ? "persona" : "personas"}…`
            : activePersona
              ? `Message ${activePersona.name}…`
              : "Type your message…"
        }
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
        <CharacterCounter id="chat-message-count" value={input} maxLength={MAX_MESSAGE_LENGTH} />
      </div>
      {error ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <p className="text-sm text-red-600" role="alert">{error}</p>
          {input.trim() ? <span className="text-xs text-stone-500 dark:text-stone-400">Your message is ready to retry.</span> : null}
        </div>
      ) : null}
      <button
        type="submit"
        disabled={isSending || !input.trim() || targetPersonaIds.length === 0}
        className="mt-3 inline-flex items-center gap-2 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-700 active:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-400 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 dark:disabled:bg-stone-600"
      >
        {isSending ? (
          <>
            <LoadingSpinner label="Waiting for persona reply" />{" "}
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
        <p aria-live="off" className="mt-2 text-xs text-stone-600 dark:text-stone-400">
          Waiting for {targetPersonaIds.length} persona{targetPersonaIds.length === 1 ? "" : "s"} · elapsed{" "}
          {elapsedMs == null ? "…" : formatElapsed(elapsedMs)}
        </p>
      ) : null}
      {!isSending && disabledReason ? (
        <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">{disabledReason}</p>
      ) : null}
    </form>
  );
}

function formatElapsed(milliseconds: number): string {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}
