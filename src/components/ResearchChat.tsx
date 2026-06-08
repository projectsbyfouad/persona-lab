"use client";

import { useMemo, useState } from "react";

import { MessageContent } from "@/components/MessageContent";
import type { Message, PersonaWithAttributes } from "@/lib/types";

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
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const personaNames = useMemo(
    () => new Map(personas.map((persona) => [persona.id, persona.name])),
    [personas],
  );

  const hasConversation = messages.length > 0;
  const hasNewMessagesSinceSummary =
    summary !== null && messages.length > messagesAtLastSummary;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const question = input.trim();
    if (!question || isSending) {
      return;
    }

    setIsSending(true);
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question }),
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
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
      <section className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="border-b border-stone-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-stone-900">Research chat</h2>
          <p className="text-sm text-stone-500">
            Ask a question — each persona responds. Summarize the conversation when you are ready.
          </p>
        </div>

        <div className="max-h-[32rem] space-y-4 overflow-y-auto px-5 py-5">
          {messages.length === 0 ? (
            <p className="text-sm text-stone-500">
              Start by asking how your selected personas would react to an idea, feature, or message.
            </p>
          ) : (
            messages.map((message) => (
              <article
                key={message.id}
                className={`rounded-xl px-4 py-3 text-sm leading-6 ${
                  message.role === "user"
                    ? "bg-stone-900 text-white"
                    : message.role === "assistant"
                      ? "border border-amber-200 bg-amber-50 text-stone-800"
                      : "border border-stone-200 bg-stone-50 text-stone-700"
                }`}
              >
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide opacity-70">
                  {message.role === "persona"
                    ? personaNames.get(message.persona_id ?? -1) ?? "Persona"
                    : message.role}
                </p>
                <MessageContent
                  content={message.content}
                  format={message.role === "user" ? "plain" : "markdown"}
                  tone={message.role === "user" ? "dark" : "light"}
                />
              </article>
            ))
          )}
        </div>

        <form onSubmit={handleSubmit} className="border-t border-stone-100 p-5">
          <label htmlFor="research-question" className="sr-only">
            Research question
          </label>
          <textarea
            id="research-question"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            rows={3}
            placeholder="How would these personas react to a $15/month subscription?"
            className="w-full rounded-xl border border-stone-300 px-4 py-3 text-sm text-stone-900"
          />
          {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            className="mt-3 rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400"
          >
            {isSending ? "Simulating responses..." : "Ask personas"}
          </button>
        </form>
      </section>

      <aside className="space-y-4">
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
            Selected personas
          </h3>
          <ul className="mt-3 space-y-2">
            {personas.map((persona) => (
              <li key={persona.id} className="text-sm text-stone-700">
                <span className="font-medium text-stone-900">{persona.name}</span>
                {persona.occupation ? ` · ${persona.occupation}` : ""}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-amber-800">
              Latest summary
            </h3>
            {hasConversation && !summary ? (
              <button
                type="button"
                onClick={handleSummarize}
                disabled={isSummarizing}
                className="shrink-0 rounded-full bg-amber-800 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-amber-900 disabled:cursor-not-allowed disabled:bg-amber-400"
              >
                {isSummarizing ? "Summarizing..." : "Summarize conversation"}
              </button>
            ) : null}
            {hasNewMessagesSinceSummary ? (
              <button
                type="button"
                onClick={handleSummarize}
                disabled={isSummarizing}
                className="shrink-0 rounded-full bg-amber-800 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-amber-900 disabled:cursor-not-allowed disabled:bg-amber-400"
              >
                {isSummarizing ? "Updating..." : "Update summary"}
              </button>
            ) : null}
          </div>
          <div className="mt-3 text-sm leading-6 text-stone-700">
            {summary ? (
              <MessageContent content={summary} format="markdown" />
            ) : (
              <p>
                Use &ldquo;Summarize conversation&rdquo; when you want a synthesis across all questions and persona replies.
              </p>
            )}
          </div>
          {summaryError ? (
            <p className="mt-2 text-sm text-red-600">{summaryError}</p>
          ) : null}
        </section>
      </aside>
    </div>
  );
}
