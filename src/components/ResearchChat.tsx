"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { MessageContent } from "@/components/MessageContent";
import { PersonaDetailContent } from "@/components/PersonaDetailContent";
import { ResearchSynthesis } from "@/components/ResearchSynthesis";
import { getThreadMessages } from "@/lib/thread-messages";
import type {
  Message,
  PersonaWithAttributes,
  SynthesisReportWithResponses,
} from "@/lib/types";

type SessionMode = "conversations" | "synthesis";

interface ResearchChatProps {
  sessionId: number;
  personas: PersonaWithAttributes[];
  initialMessages: Message[];
  initialSynthesisReports: SynthesisReportWithResponses[];
}

export function ResearchChat({
  sessionId,
  personas,
  initialMessages,
  initialSynthesisReports,
}: ResearchChatProps) {
  const [messages, setMessages] = useState(initialMessages);
  const [sessionMode, setSessionMode] = useState<SessionMode>("conversations");
  const [activePersonaId, setActivePersonaId] = useState(personas[0]?.id ?? 0);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const threadScrollRef = useRef<HTMLDivElement>(null);
  const previousPersonaIdRef = useRef<number | null>(null);

  const activePersona = useMemo(
    () => personas.find((persona) => persona.id === activePersonaId),
    [personas, activePersonaId],
  );

  const threadMessages = useMemo(
    () => getThreadMessages(messages, activePersonaId),
    [messages, activePersonaId],
  );

  const messageCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const persona of personas) {
      counts.set(persona.id, getThreadMessages(messages, persona.id).length);
    }
    return counts;
  }, [messages, personas]);

  // Keep the latest message in view when the thread grows or the active persona changes.
  // Layout effect + instant scroll on persona switch avoids painting the thread at the
  // previous scroll position before animating to the bottom.
  useLayoutEffect(() => {
    const container = threadScrollRef.current;
    if (!container) {
      return;
    }

    const personaChanged = previousPersonaIdRef.current !== activePersonaId;
    previousPersonaIdRef.current = activePersonaId;

    container.scrollTo({
      top: container.scrollHeight,
      behavior: personaChanged ? "instant" : "smooth",
    });
  }, [threadMessages, activePersonaId]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const question = input.trim();
    if (!question || isSending || !activePersonaId) {
      return;
    }

    setIsSending(true);
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, personaId: activePersonaId }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to send message");
      }

      setMessages((current) => [
        ...current,
        data.userMessage,
        ...data.personaMessages,
      ]);
      setInput("");
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Something went wrong",
      );
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Session mode"
        className="flex gap-1 border-b border-stone-200 dark:border-stone-700"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sessionMode === "conversations"}
          aria-controls="session-mode-conversations"
          id="session-tab-conversations"
          onClick={() => setSessionMode("conversations")}
          className={`border-b-2 px-5 py-3 text-sm font-medium transition ${
            sessionMode === "conversations"
              ? "border-amber-600 text-amber-800 dark:text-amber-300"
              : "border-transparent text-stone-500 hover:border-stone-200 hover:text-stone-700 dark:text-stone-400 dark:hover:border-stone-600 dark:hover:text-stone-200"
          }`}
        >
          Conversations
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sessionMode === "synthesis"}
          aria-controls="session-mode-synthesis"
          id="session-tab-synthesis"
          onClick={() => setSessionMode("synthesis")}
          className={`border-b-2 px-5 py-3 text-sm font-medium transition ${
            sessionMode === "synthesis"
              ? "border-amber-600 text-amber-800 dark:text-amber-300"
              : "border-transparent text-stone-500 hover:border-stone-200 hover:text-stone-700 dark:text-stone-400 dark:hover:border-stone-600 dark:hover:text-stone-200"
          }`}
        >
          Group synthesis
        </button>
      </div>

      {sessionMode === "conversations" ? (
        <div
          role="tabpanel"
          id="session-mode-conversations"
          aria-labelledby="session-tab-conversations"
          className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]"
        >
          <section className="rounded-2xl border border-stone-200 bg-white shadow-sm dark:border-stone-700 dark:bg-stone-900">
            <div className="border-b border-stone-100 px-5 py-4 dark:border-stone-800">
              <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
                Persona conversations
              </h2>
              <p className="text-sm text-stone-500 dark:text-stone-400">
                Chat with each persona in their own thread. Switch tabs to compare
                perspectives.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Persona chat threads"
              className="scrollbar-subtle flex gap-1 overflow-x-auto border-b border-stone-100 px-5 dark:border-stone-800"
            >
              {personas.map((persona) => {
                const isActive = persona.id === activePersonaId;
                const count = messageCounts.get(persona.id) ?? 0;

                return (
                  <button
                    key={persona.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls={`persona-panel-${persona.id}`}
                    id={`persona-tab-${persona.id}`}
                    onClick={() => setActivePersonaId(persona.id)}
                    className={`shrink-0 border-b-2 px-4 py-3 text-sm font-medium transition ${
                      isActive
                        ? "border-amber-600 text-amber-800"
                        : "border-transparent text-stone-500 hover:border-stone-200 hover:text-stone-700 dark:text-stone-400 dark:hover:border-stone-600 dark:hover:text-stone-200"
                    }`}
                  >
                    {persona.name}
                    {count > 0 ? (
                      <span className="ml-1.5 text-xs opacity-60">({count})</span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div
              ref={threadScrollRef}
              role="tabpanel"
              id={`persona-panel-${activePersonaId}`}
              aria-labelledby={`persona-tab-${activePersonaId}`}
              className="scrollbar-subtle max-h-[32rem] space-y-4 overflow-y-auto px-5 py-5"
            >
              {threadMessages.length === 0 ? (
                <p className="text-sm text-stone-500 dark:text-stone-400">
                  Start a conversation with{" "}
                  {activePersona?.name ?? "this persona"}. Ask how they would react
                  to an idea, feature, or message.
                </p>
              ) : (
                threadMessages.map((message) => (
                  <article
                    key={message.id}
                    className={`rounded-xl px-4 py-3 text-sm leading-6 ${
                      message.role === "user"
                        ? "ml-8 bg-stone-900 text-white dark:bg-amber-800"
                        : "mr-8 border border-stone-200 bg-stone-50 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                    }`}
                  >
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide opacity-70">
                      {message.role === "user" ? "You" : activePersona?.name}
                    </p>
                    <MessageContent
                      content={message.content}
                      format="plain"
                      tone={message.role === "user" ? "dark" : "light"}
                    />
                  </article>
                ))
              )}
            </div>

            <form onSubmit={handleSubmit} className="border-t border-stone-100 p-5 dark:border-stone-800">
              <label htmlFor="research-question" className="sr-only">
                Message for {activePersona?.name ?? "persona"}
              </label>
              <textarea
                id="research-question"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  // Enter sends; Shift+Enter inserts a newline (default textarea behavior).
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                rows={3}
                placeholder={
                  activePersona
                    ? `Message ${activePersona.name}…`
                    : "Type your message…"
                }
                className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
              />
              {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
              <button
                type="submit"
                disabled={isSending || !input.trim()}
                className="mt-3 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 dark:disabled:bg-stone-600"
              >
                {isSending
                  ? "Waiting for reply…"
                  : `Send to ${activePersona?.name ?? "persona"}`}
              </button>
            </form>
          </section>

          <aside className="lg:sticky lg:top-6 lg:self-start">
            <section className="scrollbar-subtle max-h-[calc(100vh-6rem)] overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-700 dark:bg-stone-900">
              {activePersona ? (
                <PersonaDetailContent persona={activePersona} />
              ) : (
                <p className="text-sm text-stone-500 dark:text-stone-400">
                  Select a persona to view their profile.
                </p>
              )}
            </section>
          </aside>
        </div>
      ) : (
        <div
          role="tabpanel"
          id="session-mode-synthesis"
          aria-labelledby="session-tab-synthesis"
        >
          <ResearchSynthesis
            sessionId={sessionId}
            personas={personas}
            initialReports={initialSynthesisReports}
          />
        </div>
      )}
    </div>
  );
}
