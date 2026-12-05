"use client";

import { IconDownload, IconSparkles } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { CharacterCounter } from "@/components/CharacterCounter";
import { MessageContent } from "@/components/MessageContent";
import { LoadingSpinner } from "@/components/LoadingSpinner";
import { useToast } from "@/components/ToastProvider";
import { formatPersonaField } from "@/lib/persona-format";
import { formatDateTime } from "@/lib/date-format";
import {
  downloadBlob,
  downloadTextFile,
  formatSynthesisReportAsCsv,
  formatSynthesisReportAsMarkdown,
} from "@/lib/synthesis-export";
import { mergePolledSynthesisReports } from "@/lib/synthesis-merge";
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

function formatElapsed(milliseconds: number): string {
  const totalSeconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
}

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
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState<number | null>(null);
  const previousStatusByIdRef = useRef<Map<number, SynthesisReportStatus>>(
    new Map(initialReports.map((report) => [report.id, report.status])),
  );
  const pollRequestRef = useRef(0);
  const submitInFlightRef = useRef(false);

  const hasInProgressReports = useMemo(
    () => reports.some((report) => isInProgress(report.status)),
    [reports],
  );

  const personasById = useMemo(
    () => new Map(personas.map((persona) => [persona.id, persona])),
    [personas],
  );
  const personaNames = useMemo(
    () => new Map(personas.map((persona) => [persona.id, persona.name])),
    [personas],
  );

  const activeReport = useMemo(
    () => reports.find((report) => report.id === activeReportId) ?? null,
    [reports, activeReportId],
  );
  const activeReportStart = activeReport
    ? new Date(activeReport.created_at).getTime()
    : NaN;
  const liveElapsedMs =
    clockNow != null && Number.isFinite(activeReportStart)
      ? Math.max(0, clockNow - activeReportStart)
      : null;
  const completedElapsedMs =
    activeReport?.status === "completed"
      ? Math.max(
          0,
          new Date(activeReport.updated_at).getTime() - activeReportStart,
        )
      : null;

  async function exportActiveReportPdf() {
    if (!activeReport || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const response = await fetch(
        `/api/sessions/${sessionId}/synthesis/${activeReport.id}/pdf`,
      );
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(
          typeof data.error === "string" ? data.error : "Could not generate PDF",
        );
      }
      const blob = await response.blob();
      const downloaded = downloadBlob(
        `synthesis-report-${activeReport.id}.pdf`,
        blob,
      );
      if (!downloaded) throw new Error("The browser could not start the download.");
      showToast("Synthesis report exported as PDF.", "success");
    } catch (exportError) {
      showToast(
        exportError instanceof Error
          ? `Could not export PDF: ${exportError.message}`
          : "Could not export PDF. Please try again.",
        "error",
      );
    } finally {
      setIsExportingPdf(false);
    }
  }

  function exportActiveReport(format: "markdown" | "csv") {
    if (!activeReport) return;
    try {
      const markdown = format === "markdown";
      const content = markdown
        ? formatSynthesisReportAsMarkdown(activeReport, personaNames)
        : formatSynthesisReportAsCsv(activeReport, personaNames);
      const downloaded = downloadTextFile(
        `synthesis-report-${activeReport.id}.${markdown ? "md" : "csv"}`,
        content,
        markdown ? "text/markdown;charset=utf-8" : "text/csv;charset=utf-8",
      );
      if (!downloaded) throw new Error("The browser could not start the download.");
      showToast(`Synthesis report exported as ${markdown ? "Markdown" : "CSV"}.`, "success");
    } catch (exportError) {
      showToast(
        exportError instanceof Error
          ? `Could not export report: ${exportError.message}`
          : "Could not export report. Please try again.",
        "error",
      );
    }
  }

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
      const requestId = ++pollRequestRef.current;
      try {
        const response = await fetch(`/api/sessions/${sessionId}/synthesis`);
        const data = await response.json();

        if (
          !response.ok ||
          cancelled ||
          requestId !== pollRequestRef.current ||
          !Array.isArray(data.reports)
        ) {
          return;
        }

        const nextReports = data.reports as SynthesisReportWithResponses[];
        setReports((current) =>
          mergePolledSynthesisReports(current, nextReports),
        );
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

  useEffect(() => {
    if (!hasInProgressReports) {
      setClockNow(null);
      return;
    }
    setClockNow(Date.now());
    const timerId = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timerId);
  }, [hasInProgressReports]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || submitInFlightRef.current) {
      return;
    }

    submitInFlightRef.current = true;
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
      showToast(`Started synthesis across ${personas.length} personas.`, "info");
    } catch (submitError) {
      const message = submitError instanceof Error ? submitError.message : "Something went wrong";
      setError(message);
      showToast(message, "error");
    } finally {
      submitInFlightRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
      <section className="rounded-2xl border border-orange-200 bg-white shadow-sm dark:border-orange-800 dark:bg-stone-900">
        <div className="border-b border-orange-100 px-6 py-5 dark:border-orange-900">
          <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
            Group synthesis
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-stone-500 dark:text-stone-400">
            Ask all selected personas the same question and get a combined
            analysis. Synthesis runs in the background — you can leave this page
            and return when it is ready.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="border-b border-orange-100 px-6 py-5 dark:border-orange-900">
          <label htmlFor="synthesis-question" className="text-sm font-medium text-stone-700 dark:text-stone-300">
            Research question
          </label>
          <textarea
            id="synthesis-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            rows={3}
            maxLength={MAX_SYNTHESIS_QUESTION_LENGTH}
            aria-describedby="synthesis-question-count"
            disabled={isSubmitting}
            placeholder="e.g. How would you react to a $15/month subscription for this feature?"
            className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-900 focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-600/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
          />
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-stone-400 dark:text-stone-500">
              Runs in the background; timing varies with provider response times.
            </p>
            <CharacterCounter id="synthesis-question-count" value={question} maxLength={MAX_SYNTHESIS_QUESTION_LENGTH} />
          </div>
          {error ? <p className="mt-2 text-sm text-red-600" role="alert">{error}</p> : null}
          <button
            type="submit"
            disabled={isSubmitting || !question.trim() || personas.length === 0}
            className="mt-3 inline-flex items-center gap-2 rounded-full bg-orange-800 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-orange-900 active:bg-orange-950 disabled:cursor-not-allowed disabled:bg-orange-400 dark:disabled:bg-orange-900/50"
          >
            {isSubmitting
              ? <><LoadingSpinner label="Starting synthesis" /> <span>Starting synthesis…</span></>
              : <><IconSparkles className="size-4" stroke={1.75} aria-hidden />Ask all {personas.length} personas</>}
          </button>
          {!question.trim() || personas.length === 0 ? (
            <p className="mt-2 text-xs text-stone-500 dark:text-stone-400" aria-live="polite">
              {personas.length === 0
                ? "No personas in this session. Add at least one persona to ask a question."
                : "Enter a research question first."}
            </p>
          ) : null}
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
                  className="rounded-xl border border-orange-200 bg-orange-50/60 p-5 dark:border-orange-800 dark:bg-orange-950/50"
                >
                  <p className="text-sm font-medium text-orange-900 dark:text-orange-200">
                    {activeReport.status === "pending"
                      ? "Queued — preparing the persona responses…"
                      : activeReport.responses.length < personas.length
                        ? `Collecting responses: ${activeReport.responses.length} of ${personas.length} complete…`
                        : "All persona responses collected. Synthesizing the group report…"}
                  </p>
                  <p className="mt-2 text-sm leading-6 text-orange-800/80 dark:text-orange-300/80">
                    Responses are collected independently, then combined into a report. Processing continues on the server while you switch tabs or leave; the saved report loads when you return.
                  </p>
                  <p aria-live="off" className="mt-2 text-xs font-medium text-orange-800 dark:text-orange-300">
                    Elapsed: {liveElapsedMs == null ? "starting timer…" : formatElapsed(liveElapsedMs)}
                  </p>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-orange-200 dark:bg-orange-900">
                    <div
                      className="h-full rounded-full bg-orange-700 transition-all dark:bg-orange-400"
                      style={{
                        width: `${activeReport.status === "pending" ? 4 : Math.max(8, Math.min(96, (activeReport.responses.length / Math.max(personas.length, 1)) * 90))}%`,
                      }}
                    />
                  </div>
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
                  <button
                    type="button"
                    onClick={() => setQuestion(activeReport.question)}
                    className="mt-3 rounded-full border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-900/50"
                  >
                    Retry this synthesis
                  </button>
                </div>
              ) : null}

              {activeReport.status === "completed" ? (
                <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                  Ready — synthesis completed in {completedElapsedMs == null ? "an unknown time" : formatElapsed(completedElapsedMs)}.
                </p>
              ) : null}

              {activeReport.status === "completed" && activeReport.report ? (
                <>
                  <div className="rounded-xl border border-stone-200 bg-orange-50/40 p-5 dark:border-stone-700 dark:bg-orange-950/30">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-orange-800 dark:text-orange-300">
                        Synthesis report
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => exportActiveReport("markdown")}
                          className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition hover:border-stone-400 hover:bg-stone-100 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
                        >
                          <IconDownload className="size-3.5" stroke={1.75} aria-hidden />
                          Export Markdown
                        </button>
                        <button
                          type="button"
                          onClick={() => exportActiveReport("csv")}
                          className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 transition hover:border-stone-400 hover:bg-stone-100 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
                        >
                          <IconDownload className="size-3.5" stroke={1.75} aria-hidden />
                          Export CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => void exportActiveReportPdf()}
                          disabled={isExportingPdf}
                          className="inline-flex items-center gap-1.5 rounded-full border border-orange-300 bg-orange-50 px-3 py-1 text-xs font-medium text-orange-900 transition hover:border-orange-400 hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-200 dark:hover:bg-orange-950/60"
                        >
                          {isExportingPdf ? (
                            <>
                              <LoadingSpinner label="Exporting PDF" />
                              <span>Exporting PDF…</span>
                            </>
                          ) : (
                            <>
                              <IconDownload className="size-3.5" stroke={1.75} aria-hidden />
                              Export PDF
                            </>
                          )}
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
                            {personasById.get(response.persona_id)?.name ??
                              personaNames.get(response.persona_id) ??
                              `Persona #${response.persona_id}`}
                          </p>
                          {(() => {
                            const persona = personasById.get(response.persona_id);
                            const subtitle = persona
                              ? [
                                  persona.age != null ? `Age ${persona.age}` : null,
                                  formatPersonaField("gender", persona.gender),
                                  persona.occupation,
                                  formatPersonaField("location", persona.location),
                                  formatPersonaField("income_bracket", persona.income_bracket),
                                  formatPersonaField("marital_status", persona.marital_status),
                                ].filter(Boolean).join(" · ")
                              : "";
                            const metadata = [
                              response.model,
                              typeof response.temperature === "number" ? `temp ${response.temperature}` : null,
                              typeof response.input_tokens === "number" || typeof response.output_tokens === "number"
                                ? `${response.input_tokens ?? "?"}→${response.output_tokens ?? "?"} tok`
                                : null,
                            ].filter(Boolean).join(" · ");
                            return (
                              <>
                                {subtitle ? <p className="mb-2 text-xs text-stone-500 dark:text-stone-400">{subtitle}</p> : null}
                                {metadata ? <p className="mb-2 font-mono text-[11px] text-stone-400 dark:text-stone-500">{metadata}</p> : null}
                              </>
                            );
                          })()}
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
                          ? "border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200"
                          : "border-stone-200 bg-white text-stone-700 hover:border-stone-300 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300 dark:hover:border-stone-600"
                      }`}
                    >
                      <span className="line-clamp-2">{report.question}</span>
                      <span className="mt-1 flex items-center gap-2 text-xs text-stone-400 dark:text-stone-500">
                        <span>{formatDateTime(report.created_at)}</span>
                        {label ? (
                          <span
                            className={
                              report.status === "failed"
                                ? "font-medium text-red-600"
                                : "font-medium text-orange-700"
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
