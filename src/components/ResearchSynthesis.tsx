"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { CharacterCounter } from "@/components/CharacterCounter";
import { MessageContent } from "@/components/MessageContent";
import { useToast } from "@/components/ToastProvider";
import {
  downloadTextFile,
  formatSynthesisReportAsCsv,
  formatSynthesisReportAsMarkdown,
} from "@/lib/synthesis-export";
import type {
  PersonaWithAttributes,
  SynthesisReportStatus,
  SynthesisReportWithResponses,
} from "@/lib/types";

const MAX_SYNTHESIS_QUESTION_LENGTH = 2000;

interface ResearchSynthesisProps {
  sessionId: number;
  personas: PersonaWithAttributes[];
  initialReports: SynthesisReportWithResponses[];
}

const POLL_INTERVAL_MS = 3000;
const SECONDS_PER_PERSONA_ESTIMATE = 4;

function isInProgress(status: SynthesisReportStatus): boolean {
  return status === "pending" || status === "processing";
}

function statusLabel(status: SynthesisReportStatus): string {
  switch (status) {
    case "pending":
      return "Queued";
    case "processing":
      return "In progress";
    case "failed":
      return "Failed";
    default:
      return "";
  }
}

export function ResearchSynthesis({
  sessionId,
  personas,
  initialReports,
}: ResearchSynthesisProps) {
  const { showToast } = useToast();
  const [reports, setReports] = useState(initialReports);
  const [activeReportId, setActiveReportId] = useState<number | null>(
    initialReports[0]?.id ?? null,
  );
  const [question, setQuestion] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previousStatusByIdRef = useRef<Map<number, SynthesisReportStatus>>(
    new Map(initialReports.map((report) => [report.id, report.status])),
  );

  const hasInProgressReports = useMemo(
    () => reports.some((report) => isInProgress(report.status)),
    [reports],
  );

  const personaNames = useMemo(
    () => new Map(personas.map((persona) => [persona.id, persona.name])),
    [personas],
  );

  const activeReport = useMemo(
    () => reports.find((report) => report.id === activeReportId) ?? null,
    [reports, activeReportId],
  );

  const estimatedSeconds = Math.max(
    10,
    personas.length * SECONDS_PER_PERSONA_ESTIMATE + 5,
  );

  useEffect(() => {
    const previousStatuses = previousStatusByIdRef.current;

    for (const report of reports) {
      const previous = previousStatuses.get(report.id);
      if (previous && isInProgress(previous) && !isInProgress(report.status)) {
        if (report.status === "completed") {
          showToast("Group synthesis report is ready.", "success");
        } else if (report.status === "failed") {
          showToast(
            report.error_message ?? "Group synthesis failed.",
            "error",
          );
        }
      }
      previousStatuses.set(report.id, report.status);
    }
  }, [reports, showToast]);

  useEffect(() => {
    if (!hasInProgressReports) {
      return;
    }

    let cancelled = false;

    async function pollReports() {
      try {
        const response = await fetch(`/api/sessions/${sessionId}/synthesis`);
        const data = await response.json();

        if (!response.ok || cancelled) {
          return;
        }

        const nextReports = data.reports as SynthesisReportWithResponses[];
        setReports(nextReports);
      } catch (pollError) {
        console.error("Failed to poll synthesis reports:", pollError);
      }
    }

    void pollReports();
    const intervalId = window.setInterval(() => {
      void pollReports();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [hasInProgressReports, sessionId]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch(`/api/sessions/${sessionId}/synthesis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmedQuestion }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to start group synthesis");
      }

      const newReport = data.report as SynthesisReportWithResponses;
      previousStatusByIdRef.current.set(newReport.id, newReport.status);
      setReports((current) => [newReport, ...current]);
      setActiveReportId(newReport.id);
      setQuestion("");
      showToast(
        `Started synthesis across ${personas.length} personas (about ${estimatedSeconds}s).`,
        "info",
      );
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Something went wrong",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
      <section className="rounded-2xl border border-amber-200 bg-white shadow-sm dark:border-amber-800 dark:bg-stone-900">
        <div className="border-b border-amber-100 px-6 py-5 dark:border-amber-900">
          <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
            Group synthesis
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-stone-500 dark:text-stone-400">
            Ask all selected personas the same question and get a combined
            analysis. Synthesis runs in the background — you can leave this page
            and return when it is ready.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="border-b border-amber-100 px-6 py-5 dark:border-amber-900">
          <label htmlFor="synthesis-question" className="text-sm font-medium text-stone-700 dark:text-stone-300">
            Research question
          </label>
          <textarea
            id="synthesis-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            rows={3}
            maxLength={MAX_SYNTHESIS_QUESTION_LENGTH}
            disabled={isSubmitting}
            placeholder="e.g. How would you react to a $15/month subscription for this feature?"
            className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
          />
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-stone-400 dark:text-stone-500">
              Estimated time: ~{estimatedSeconds} seconds for {personas.length}{" "}
              {personas.length === 1 ? "persona" : "personas"}
            </p>
            <CharacterCounter value={question} maxLength={MAX_SYNTHESIS_QUESTION_LENGTH} />
          </div>
          {error ? <p className="mt-2 text-sm text-red-600" role="alert">{error}</p> : null}
          <button
            type="submit"
            disabled={isSubmitting || !question.trim()}
            className="mt-3 rounded-full bg-amber-800 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-amber-900 active:bg-amber-950 disabled:cursor-not-allowed disabled:bg-amber-400 dark:disabled:bg-amber-900/50"
          >
            {isSubmitting
              ? "Starting synthesis…"
              : `Ask all ${personas.length} personas`}
          </button>
        </form>

        <div className="px-6 py-5" aria-live="polite">
          {activeReport ? (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-400 dark:text-stone-500">
                  Question
                </p>
                <p className="mt-1 text-sm leading-6 text-stone-800 dark:text-stone-200">
                  {activeReport.question}
                </p>
              </div>

              {isInProgress(activeReport.status) ? (
                <div
                  role="status"
                  className="rounded-xl border border-amber-200 bg-amber-50/60 p-5 dark:border-amber-800 dark:bg-amber-950/50"
                >
                  <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
                    Collecting feedback from {personas.length} personas (usually ~{estimatedSeconds} seconds)…
                  </p>
                  <p className="mt-2 text-sm leading-6 text-amber-800/80 dark:text-amber-300/80">
                    Each persona answers independently (~{SECONDS_PER_PERSONA_ESTIMATE}s per persona) before
                    responses are synthesized. You can switch tabs or leave this
                    page — you will get a notification here when the report is ready.
                  </p>
                </div>
              ) : null}

              {activeReport.status === "failed" ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-5 dark:border-red-900 dark:bg-red-950/50">
                  <p className="text-sm font-medium text-red-800 dark:text-red-300">
                    Synthesis failed
                  </p>
                  <p className="mt-2 text-sm leading-6 text-red-700 dark:text-red-400">
                    {activeReport.error_message ??
                      "Something went wrong while generating this report."}
                  </p>
                </div>
              ) : null}

              {activeReport.status === "completed" && activeReport.report ? (
                <>
                  <div className="rounded-xl border border-stone-200 bg-amber-50/40 p-5 dark:border-stone-700 dark:bg-amber-950/30">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                        Synthesis report
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const markdown = formatSynthesisReportAsMarkdown(
                              activeReport,
                              personaNames,
                            );
                            downloadTextFile(
                              `synthesis-report-${activeReport.id}.md`,
                              markdown,
                              "text/markdown;charset=utf-8",
                            );
                          }}
                          className="rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition hover:border-stone-400 hover:bg-stone-100 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
                        >
                          Export Markdown
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const csv = formatSynthesisReportAsCsv(
                              activeReport,
                              personaNames,
                            );
                            downloadTextFile(
                              `synthesis-report-${activeReport.id}.csv`,
                              csv,
                              "text/csv;charset=utf-8",
                            );
                          }}
                          className="rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition hover:border-stone-400 hover:bg-stone-100 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
                        >
                          Export CSV
                        </button>
                      </div>
                    </div>
                    <MessageContent content={activeReport.report} format="markdown" />
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-stone-400 dark:text-stone-500">
                      Individual responses
                    </p>
                    <div className="mt-3 space-y-3">
                      {activeReport.responses.map((response) => (
                        <article
                          key={response.id}
                          className="rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm leading-6 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                        >
                          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                            {personaNames.get(response.persona_id) ?? "Persona"}
                          </p>
                          <MessageContent content={response.content} format="plain" />
                        </article>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          ) : (
            <p className="text-sm leading-6 text-stone-600 dark:text-stone-400">
              Enter a research question above to collect one-shot feedback from
              every persona in this session and generate a grouped synthesis
              report.
            </p>
          )}
        </div>
      </section>

      <aside className="space-y-4">
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-700 dark:bg-stone-900">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Personas in this session
          </h3>
          <ul className="mt-3 space-y-2">
            {personas.map((persona) => (
              <li key={persona.id} className="text-sm text-stone-700 dark:text-stone-300">
                {persona.name}
              </li>
            ))}
          </ul>
        </section>

        {reports.length > 0 ? (
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-700 dark:bg-stone-900">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
              Past reports
            </h3>
            <ul className="mt-3 space-y-2">
              {reports.map((report) => {
                const isActive = report.id === activeReportId;
                const label = statusLabel(report.status);

                return (
                  <li key={report.id}>
                    <button
                      type="button"
                      onClick={() => setActiveReportId(report.id)}
                      className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition ${
                        isActive
                          ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
                          : "border-stone-200 bg-white text-stone-700 hover:border-stone-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:border-stone-600"
                      }`}
                    >
                      <span className="line-clamp-2">{report.question}</span>
                      <span className="mt-1 flex items-center gap-2 text-xs text-stone-400 dark:text-stone-500">
                        <span>{new Date(report.created_at).toLocaleString()}</span>
                        {label ? (
                          <span
                            className={
                              report.status === "failed"
                                ? "font-medium text-red-600"
                                : "font-medium text-amber-700"
                            }
                          >
                            {label}
                          </span>
                        ) : null}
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
