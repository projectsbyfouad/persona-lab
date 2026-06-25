"use client";

import { useMemo, useState } from "react";

import { MessageContent } from "@/components/MessageContent";
import { getThreadMessages } from "@/lib/thread-messages";
import type { Message, PersonaWithAttributes } from "@/lib/types";

type SessionMode = "conversations" | "synthesis";

interface ResearchChatProps {
  sessionId: number;
  personas: PersonaWithAttributes[];
  initialMessages: Message[];
  initialSummary: string | null;
}

export function ResearchChat({
  sessionId,
  personas,
  initialMessages,
  initialSummary,
}: ResearchChatProps) {
  const [messages, setMessages] = useState(initialMessages);
  const [summary, setSummary] = useState(initialSummary);
  const [messagesAtLastSummary, setMessagesAtLastSummary] = useState(
    initialSummary ? initialMessages.length : 0,
  );
  const [sessionMode, setSessionMode] = useState<SessionMode>("conversations");
  const [activePersonaId, setActivePersonaId] = useState(personas[0]?.id ?? 0);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);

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

  const personasWithMessages = useMemo(
    () => personas.filter((persona) => (messageCounts.get(persona.id) ?? 0) > 0),
    [personas, messageCounts],
  );

  const hasConversation = messages.length > 0;
  const hasNewMessagesSinceSummary =
    summary !== null && messages.length > messagesAtLastSummary;
  const synthesisNeedsUpdate = !summary && hasConversation;
  const synthesisTabHint =
    hasNewMessagesSinceSummary || synthesisNeedsUpdate ? "update available" : null;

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

  async function handleSummarize() {
    if (!hasConversation || isSummarizing) {
      return;
    }

    setIsSummarizing(true);
    setSummaryError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}/summarize`, {
        method: "POST",
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to summarize conversation");
      }

      setSummary(data.summary);
      setMessagesAtLastSummary(messages.length);
    } catch (summarizeError) {
      setSummaryError(
        summarizeError instanceof Error
          ? summarizeError.message
          : "Something went wrong",
      );
    } finally {
      setIsSummarizing(false);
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
          Synthesis report
          {synthesisTabHint ? (
            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
              {synthesisTabHint}
            </span>
          ) : null}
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

            <section className="rounded-2xl border border-stone-200 bg-stone-50 p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-stone-800">
                Ready for synthesis?
              </h3>
              <p className="mt-2 text-sm leading-6 text-stone-600">
                When you have enough feedback from your persona threads, switch to
                the{" "}
                <button
                  type="button"
                  onClick={() => setSessionMode("synthesis")}
                  className="font-medium text-amber-700 underline decoration-amber-300 underline-offset-2 hover:text-amber-800"
                >
                  Synthesis report
                </button>{" "}
                tab to generate a combined analysis across all personas.
              </p>
            </section>
          </aside>
        </div>
      ) : (
        <div
          role="tabpanel"
          id="session-mode-synthesis"
          aria-labelledby="session-tab-synthesis"
          className="rounded-2xl border border-amber-200 bg-white shadow-sm"
        >
          <div className="border-b border-amber-100 px-6 py-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-stone-900">
                  Synthesis report
                </h2>
                <p className="mt-1 max-w-2xl text-sm text-stone-500">
                  Combined analysis of feedback from all selected personas. Generate
                  or refresh the report after you have conversation threads to
                  synthesize.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {hasConversation && !summary ? (
                  <button
                    type="button"
                    onClick={handleSummarize}
                    disabled={isSummarizing}
                    className="rounded-full bg-amber-800 px-4 py-2 text-sm font-medium text-white transition hover:bg-amber-900 disabled:cursor-not-allowed disabled:bg-amber-400"
                  >
                    {isSummarizing ? "Generating…" : "Generate report"}
                  </button>
                ) : null}
                {hasNewMessagesSinceSummary ? (
                  <button
                    type="button"
                    onClick={handleSummarize}
                    disabled={isSummarizing}
                    className="rounded-full bg-amber-800 px-4 py-2 text-sm font-medium text-white transition hover:bg-amber-900 disabled:cursor-not-allowed disabled:bg-amber-400"
                  >
                    {isSummarizing ? "Updating…" : "Update report"}
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid gap-6 border-b border-amber-100 px-6 py-5 lg:grid-cols-[minmax(0,2fr)_minmax(240px,1fr)]">
            <div className="min-h-[20rem] rounded-xl border border-stone-200 bg-amber-50/40 p-5">
              {summary ? (
                <MessageContent content={summary} format="markdown" />
              ) : hasConversation ? (
                <p className="text-sm leading-6 text-stone-600">
                  You have conversation threads ready to synthesize. Click{" "}
                  <strong>Generate report</strong> to produce a combined analysis
                  across {personasWithMessages.length}{" "}
                  {personasWithMessages.length === 1 ? "persona" : "personas"}.
                </p>
              ) : (
                <p className="text-sm leading-6 text-stone-600">
                  No conversation threads yet. Switch to the{" "}
                  <button
                    type="button"
                    onClick={() => setSessionMode("conversations")}
                    className="font-medium text-amber-700 underline decoration-amber-300 underline-offset-2 hover:text-amber-800"
                  >
                    Conversations
                  </button>{" "}
                  tab to chat with personas, then return here to generate a grouped
                  synthesis of their feedback.
                </p>
              )}
              {summaryError ? (
                <p className="mt-3 text-sm text-red-600">{summaryError}</p>
              ) : null}
            </div>

            <aside className="space-y-4">
              <section className="rounded-xl border border-stone-200 bg-white p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Personas in this session
                </h3>
                <ul className="mt-3 space-y-2">
                  {personas.map((persona) => {
                    const count = messageCounts.get(persona.id) ?? 0;
                    return (
                      <li
                        key={persona.id}
                        className="flex items-center justify-between gap-2 text-sm text-stone-700"
                      >
                        <span>{persona.name}</span>
                        <span
                          className={`text-xs ${
                            count > 0 ? "text-amber-700" : "text-stone-400"
                          }`}
                        >
                          {count > 0
                            ? `${count} message${count === 1 ? "" : "s"}`
                            : "No messages"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>

              {summary && !hasNewMessagesSinceSummary ? (
                <p className="text-xs leading-5 text-stone-500">
                  Report is up to date with the latest conversations. Add more
                  messages in the Conversations tab, then update the report here.
                </p>
              ) : null}

              {hasNewMessagesSinceSummary ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
                  New messages since the last report. Update to include the latest
                  feedback.
                </p>
              ) : null}
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
