"use client";

import { useMemo, useState } from "react";

import { MessageContent } from "@/components/MessageContent";
import type {
  PersonaWithAttributes,
  SynthesisReportWithResponses,
} from "@/lib/types";

interface ResearchSynthesisProps {
  sessionId: number;
  personas: PersonaWithAttributes[];
  initialReports: SynthesisReportWithResponses[];
}

export function ResearchSynthesis({
  sessionId,
  personas,
  initialReports,
}: ResearchSynthesisProps) {
  const [reports, setReports] = useState(initialReports);
  const [activeReportId, setActiveReportId] = useState<number | null>(
    initialReports[0]?.id ?? null,
  );
  const [question, setQuestion] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const personaNames = useMemo(
    () => new Map(personas.map((persona) => [persona.id, persona.name])),
    [personas],
  );

  const activeReport = useMemo(
    () => reports.find((report) => report.id === activeReportId) ?? null,
    [reports, activeReportId],
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || isRunning) {
      return;
    }

    setIsRunning(true);
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}/synthesis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmedQuestion }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to run group synthesis");
      }

      const newReport = data.report as SynthesisReportWithResponses;
      setReports((current) => [newReport, ...current]);
      setActiveReportId(newReport.id);
      setQuestion("");
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Something went wrong",
      );
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
      <section className="rounded-2xl border border-amber-200 bg-white shadow-sm">
        <div className="border-b border-amber-100 px-6 py-5">
          <h2 className="text-lg font-semibold text-stone-900">
            Group synthesis
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-stone-500">
            Ask all selected personas the same question and get a combined
            analysis. This is separate from the Conversations tab — responses
            here do not use or affect your chat threads.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="border-b border-amber-100 px-6 py-5">
          <label htmlFor="synthesis-question" className="text-sm font-medium text-stone-700">
            Research question
          </label>
          <textarea
            id="synthesis-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            rows={3}
            placeholder="e.g. How would you react to a $15/month subscription for this feature?"
            className="mt-2 w-full rounded-xl border border-stone-300 px-4 py-3 text-sm text-stone-900"
          />
          {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
          <button
            type="submit"
            disabled={isRunning || !question.trim()}
            className="mt-3 rounded-full bg-amber-800 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-amber-900 disabled:cursor-not-allowed disabled:bg-amber-400"
          >
            {isRunning
              ? `Collecting feedback from ${personas.length} personas…`
              : `Ask all ${personas.length} personas`}
          </button>
        </form>

        <div className="px-6 py-5">
          {activeReport ? (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                  Question
                </p>
                <p className="mt-1 text-sm leading-6 text-stone-800">
                  {activeReport.question}
                </p>
              </div>

              <div className="rounded-xl border border-stone-200 bg-amber-50/40 p-5">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-amber-800">
                  Synthesis report
                </p>
                <MessageContent content={activeReport.report} format="markdown" />
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
                  Individual responses
                </p>
                <div className="mt-3 space-y-3">
                  {activeReport.responses.map((response) => (
                    <article
                      key={response.id}
                      className="rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm leading-6 text-stone-700"
                    >
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">
                        {personaNames.get(response.persona_id) ?? "Persona"}
                      </p>
                      <MessageContent content={response.content} format="plain" />
                    </article>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm leading-6 text-stone-600">
              Enter a research question above to collect one-shot feedback from
              every persona in this session and generate a grouped synthesis
              report.
            </p>
          )}
        </div>
      </section>

      <aside className="space-y-4">
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Personas in this session
          </h3>
          <ul className="mt-3 space-y-2">
            {personas.map((persona) => (
              <li key={persona.id} className="text-sm text-stone-700">
                {persona.name}
              </li>
            ))}
          </ul>
        </section>

        {reports.length > 0 ? (
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Past reports
            </h3>
            <ul className="mt-3 space-y-2">
              {reports.map((report) => {
                const isActive = report.id === activeReportId;
                return (
                  <li key={report.id}>
                    <button
                      type="button"
                      onClick={() => setActiveReportId(report.id)}
                      className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition ${
                        isActive
                          ? "border-amber-300 bg-amber-50 text-amber-900"
                          : "border-stone-200 bg-white text-stone-700 hover:border-stone-300"
                      }`}
                    >
                      <span className="line-clamp-2">{report.question}</span>
                      <span className="mt-1 block text-xs text-stone-400">
                        {new Date(report.created_at).toLocaleString()}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </aside>
    </div>
  );
}
