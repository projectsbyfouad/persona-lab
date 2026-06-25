"use client";

import { useMemo, useState } from "react";

import { MessageContent } from "@/components/MessageContent";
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
        className="flex gap-1 border-b border-stone-200"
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
              ? "border-amber-600 text-amber-800"
              : "border-transparent text-stone-500 hover:border-stone-200 hover:text-stone-700"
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
              ? "border-amber-600 text-amber-800"
              : "border-transparent text-stone-500 hover:border-stone-200 hover:text-stone-700"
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
          <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
            <div className="border-b border-stone-100 px-5 py-4">
              <h2 className="text-lg font-semibold text-stone-900">
                Persona conversations
              </h2>
              <p className="text-sm text-stone-500">
                Chat with each persona in their own thread. Switch tabs to compare
                perspectives.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Persona chat threads"
              className="flex gap-1 overflow-x-auto border-b border-stone-100 px-5"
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
                        : "border-transparent text-stone-500 hover:border-stone-200 hover:text-stone-700"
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
              role="tabpanel"
              id={`persona-panel-${activePersonaId}`}
              aria-labelledby={`persona-tab-${activePersonaId}`}
              className="max-h-[32rem] space-y-4 overflow-y-auto px-5 py-5"
            >
              {threadMessages.length === 0 ? (
                <p className="text-sm text-stone-500">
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
                        ? "ml-8 bg-stone-900 text-white"
                        : "mr-8 border border-stone-200 bg-stone-50 text-stone-700"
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

            <form onSubmit={handleSubmit} className="border-t border-stone-100 p-5">
              <label htmlFor="research-question" className="sr-only">
                Message for {activePersona?.name ?? "persona"}
              </label>
              <textarea
                id="research-question"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                rows={3}
                placeholder={
                  activePersona
                    ? `Message ${activePersona.name}…`
                    : "Type your message…"
                }
                className="w-full rounded-xl border border-stone-300 px-4 py-3 text-sm text-stone-900"
              />
              {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
              <button
                type="submit"
                disabled={isSending || !input.trim()}
                className="mt-3 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400"
              >
                {isSending
                  ? "Waiting for reply…"
                  : `Send to ${activePersona?.name ?? "persona"}`}
              </button>
            </form>
          </section>

          <aside className="space-y-4">
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
                {activePersona ? activePersona.name : "Persona"}
              </h3>
              {activePersona ? (
                <dl className="mt-3 space-y-2 text-sm text-stone-700">
                  {activePersona.occupation ? (
                    <div>
                      <dt className="text-xs uppercase tracking-wide text-stone-400">
                        Occupation
                      </dt>
                      <dd>{activePersona.occupation}</dd>
                    </div>
                  ) : null}
                  {activePersona.location ? (
                    <div>
                      <dt className="text-xs uppercase tracking-wide text-stone-400">
                        Location
                      </dt>
                      <dd>{activePersona.location}</dd>
                    </div>
                  ) : null}
                  {activePersona.communication_style ? (
                    <div>
                      <dt className="text-xs uppercase tracking-wide text-stone-400">
                        Style
                      </dt>
                      <dd>{activePersona.communication_style}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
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
