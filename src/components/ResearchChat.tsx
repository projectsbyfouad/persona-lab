"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PersonaDetailContent } from "@/components/PersonaDetailContent";
import { PersonaProfileNameButton } from "@/components/PersonaProfileNameButton";
import { ResearchChatComposer } from "@/components/ResearchChatComposer";
import { ResearchSynthesis } from "@/components/ResearchSynthesis";
import { ResearchThreadMessageList } from "@/components/ResearchThreadMessageList";
import { useToast } from "@/components/ToastProvider";
import { handleTabListKeyDown } from "@/lib/tab-keyboard";
import { getThreadMessages } from "@/lib/thread-messages";
import type {
  Message,
  PersonaWithAttributes,
  SynthesisReportWithResponses,
} from "@/lib/types";

type SessionMode = "conversations" | "synthesis";

const SESSION_MODES: readonly SessionMode[] = ["conversations", "synthesis"];
const CHAT_PROVIDER_TIMEOUT_MS = 60 * 1000;
const CHAT_RETRY_COUNT = 3;
const INITIAL_RETRY_BACKOFF_BUDGET_MS = 8 * 1000;
const CHAT_REQUEST_TIMEOUT_BUFFER_MS = 10 * 1000;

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
  const router = useRouter();
  const { showToast } = useToast();
  const [messages, setMessages] = useState(initialMessages);
  const [sessionMode, setSessionMode] = useState<SessionMode>("conversations");
  const [activePersonaId, setActivePersonaId] = useState(personas[0]?.id ?? 0);
  const [profilePersonaId, setProfilePersonaId] = useState<number | null>(null);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sendingStartedAt, setSendingStartedAt] = useState<number | null>(null);
  const [chatClockNow, setChatClockNow] = useState<number | null>(null);
  const [pendingPersonaIds, setPendingPersonaIds] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [personaToRemove, setPersonaToRemove] = useState<PersonaWithAttributes | null>(
    null,
  );
  const [isRemovingPersona, setIsRemovingPersona] = useState(false);
  const threadScrollRef = useRef<HTMLDivElement>(null);
  const previousPersonaIdRef = useRef<number | null>(null);

  const activePersona = useMemo(
    () => personas.find((persona) => persona.id === activePersonaId),
    [personas, activePersonaId],
  );

  const profilePersona = useMemo(
    () =>
      profilePersonaId != null
        ? personas.find((persona) => persona.id === profilePersonaId)
        : undefined,
    [personas, profilePersonaId],
  );

  useEffect(() => {
    if (
      profilePersonaId != null &&
      !personas.some((persona) => persona.id === profilePersonaId)
    ) {
      setProfilePersonaId(null);
    }
  }, [personas, profilePersonaId]);

  const activePersonaIndex = useMemo(
    () => Math.max(0, personas.findIndex((persona) => persona.id === activePersonaId)),
    [personas, activePersonaId],
  );

  const activeModeIndex = SESSION_MODES.indexOf(sessionMode);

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

  const isWaitingInActiveThread =
    isSending && pendingPersonaIds.includes(activePersonaId);
  const sendingElapsedMs =
    sendingStartedAt != null && chatClockNow != null
      ? Math.max(0, chatClockNow - sendingStartedAt)
      : null;

  useEffect(() => {
    if (!isSending) {
      setChatClockNow(null);
      return;
    }
    setChatClockNow(Date.now());
    const intervalId = window.setInterval(() => setChatClockNow(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, [isSending]);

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
  }, [threadMessages, activePersonaId, isWaitingInActiveThread]);

  async function handleSend(targetPersonaIds: number[]) {
    const question = input.trim();
    if (!question || isSending || targetPersonaIds.length === 0) {
      return;
    }

    const baseOptimisticId = -Date.now();
    const optimisticMessages: Message[] = targetPersonaIds.map(
      (personaId, index) => ({
        id: baseOptimisticId - index,
        session_id: sessionId,
        role: "user",
        persona_id: personaId,
        content: question,
        created_at: new Date().toISOString(),
      }),
    );
    const optimisticIds = new Set(optimisticMessages.map((msg) => msg.id));

    setIsSending(true);
    setSendingStartedAt(Date.now());
    setPendingPersonaIds(targetPersonaIds);
    setError(null);
    setInput("");
    setMessages((current) => [...current, ...optimisticMessages]);

    try {
      const response = await fetch(`/api/sessions/${sessionId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(
          Math.max(
            5 * 60 * 1000,
            Math.ceil(targetPersonaIds.length / 3) *
              (CHAT_PROVIDER_TIMEOUT_MS * (CHAT_RETRY_COUNT + 1) +
                INITIAL_RETRY_BACKOFF_BUDGET_MS +
                CHAT_REQUEST_TIMEOUT_BUFFER_MS),
          ),
        ),
        body: JSON.stringify({
          message: question,
          personaIds: targetPersonaIds,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to send message");
      }

      const persistedUserMessages: Message[] = Array.isArray(data.userMessages)
        ? data.userMessages
        : data.userMessage
          ? [data.userMessage]
          : [];
      const persistedPersonaMessages: Message[] = Array.isArray(
        data.personaMessages,
      )
        ? data.personaMessages
        : [];

      setMessages((current) => [
        ...current.filter((message) => !optimisticIds.has(message.id)),
        ...persistedUserMessages,
        ...persistedPersonaMessages,
      ]);

      showToast(
        `Received ${persistedPersonaMessages.length === 1 ? "a reply" : "replies"} from ${persistedPersonaMessages.length} ${persistedPersonaMessages.length === 1 ? "persona" : "personas"}.`,
        "success",
      );
    } catch (submitError) {
      setMessages((current) =>
        current.filter((message) => !optimisticIds.has(message.id)),
      );
      setInput((current) => (current ? current : question));
      const failureMessage =
        submitError instanceof DOMException && submitError.name === "TimeoutError"
          ? "The chat request timed out after five minutes. Check this thread before retrying in case the reply completed."
          : submitError instanceof Error
            ? submitError.message
            : "Something went wrong";
      setError(failureMessage);
      showToast(
        failureMessage,
        "error",
      );
    } finally {
      setIsSending(false);
      setSendingStartedAt(null);
      setPendingPersonaIds([]);
    }
  }

  async function handleRemovePersona() {
    if (!personaToRemove || isRemovingPersona) {
      return;
    }

    setIsRemovingPersona(true);

    try {
      const response = await fetch(`/api/sessions/${sessionId}/personas`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personaIds: [personaToRemove.id] }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Failed to remove persona from session");
      }

      showToast(`Removed ${personaToRemove.name} from this session.`, "success");
      setPersonaToRemove(null);
      router.refresh();
    } catch (removeError) {
      showToast(
        removeError instanceof Error
          ? removeError.message
          : "Failed to remove persona",
        "error",
      );
    } finally {
      setIsRemovingPersona(false);
    }
  }

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Session mode"
        onKeyDown={(event) =>
          handleTabListKeyDown(event, SESSION_MODES, activeModeIndex, setSessionMode)
        }
        className="flex gap-1 border-b border-stone-200 dark:border-stone-700"
      >
        <button
          type="button"
          role="tab"
          tabIndex={sessionMode === "conversations" ? 0 : -1}
          aria-selected={sessionMode === "conversations"}
          aria-controls="session-mode-conversations"
          id="session-tab-conversations"
          onClick={() => setSessionMode("conversations")}
          className={`border-b-2 px-5 py-3 text-sm font-medium transition ${
            sessionMode === "conversations"
              ? "border-orange-600 text-orange-800 dark:text-orange-300"
              : "border-transparent text-stone-500 hover:border-stone-200 hover:text-stone-700 dark:text-stone-400 dark:hover:border-stone-600 dark:hover:text-stone-200"
          }`}
        >
          Conversations
        </button>
        <button
          type="button"
          role="tab"
          tabIndex={sessionMode === "synthesis" ? 0 : -1}
          aria-selected={sessionMode === "synthesis"}
          aria-controls="session-mode-synthesis"
          id="session-tab-synthesis"
          onClick={() => setSessionMode("synthesis")}
          className={`border-b-2 px-5 py-3 text-sm font-medium transition ${
            sessionMode === "synthesis"
              ? "border-orange-600 text-orange-800 dark:text-orange-300"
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
          className={`grid gap-6 ${
            profilePersona
              ? "lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]"
              : ""
          }`}
        >
          <section className="flex flex-col rounded-2xl border border-stone-200 bg-white shadow-sm dark:border-stone-700 dark:bg-stone-900">
            <div className="border-b border-stone-100 px-5 py-4 dark:border-stone-800">
              <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
                Persona conversations
              </h2>
              <p className="text-sm text-stone-500 dark:text-stone-400">
                Chat with each persona in their own thread, or send a message to
                multiple selected personas at once. Click a persona&apos;s name to
                view their profile.
              </p>
              {personas.length > 0 ? (
                <p className="mt-3 text-sm text-stone-600 dark:text-stone-300">
                  <span className="font-medium text-stone-700 dark:text-stone-200">
                    In this session:{" "}
                  </span>
                  {personas.map((persona, index) => (
                    <span key={persona.id}>
                      {index > 0 ? ", " : null}
                      <PersonaProfileNameButton
                        persona={persona}
                        onOpenProfile={setProfilePersonaId}
                        className="text-sm font-medium text-orange-800 dark:text-orange-300"
                      />
                    </span>
                  ))}
                </p>
              ) : null}
            </div>

            <div
              role="tablist"
              aria-label="Persona chat threads"
              onKeyDown={(event) =>
                handleTabListKeyDown(
                  event,
                  personas,
                  activePersonaIndex,
                  (persona) => setActivePersonaId(persona.id),
                )
              }
              className="custom-scrollbar flex gap-1 overflow-x-auto border-b border-stone-100 px-5 dark:border-stone-800"
            >
              {personas.map((persona) => {
                const isActive = persona.id === activePersonaId;
                const count = messageCounts.get(persona.id) ?? 0;

                return (
                  <div
                    key={persona.id}
                    role="tab"
                    tabIndex={isActive ? 0 : -1}
                    aria-selected={isActive}
                    aria-controls={`persona-panel-${persona.id}`}
                    id={`persona-tab-${persona.id}`}
                    onClick={() => setActivePersonaId(persona.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setActivePersonaId(persona.id);
                      }
                    }}
                    className={`flex shrink-0 cursor-pointer items-center border-b-2 px-4 py-3 text-sm font-medium transition ${
                      isActive
                        ? "border-orange-600 text-orange-800 dark:text-orange-300"
                        : "border-transparent text-stone-500 hover:border-stone-200 hover:text-stone-700 dark:text-stone-400 dark:hover:border-stone-600 dark:hover:text-stone-200"
                    }`}
                  >
                    <PersonaProfileNameButton
                      persona={persona}
                      onOpenProfile={setProfilePersonaId}
                      className={
                        isActive
                          ? "text-orange-800 dark:text-orange-300"
                          : "text-stone-500 dark:text-stone-400"
                      }
                    />
                    {count > 0 ? (
                      <span className="ml-1.5 text-xs opacity-60">({count})</span>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <ResearchThreadMessageList
              threadScrollRef={threadScrollRef}
              activePersonaId={activePersonaId}
              activePersona={activePersona}
              threadMessages={threadMessages}
              isWaitingInActiveThread={isWaitingInActiveThread}
              onOpenPersonaProfile={setProfilePersonaId}
            />

            <ResearchChatComposer
              personas={personas}
              activePersona={activePersona}
              input={input}
              onInputChange={setInput}
              isSending={isSending}
              error={error}
              elapsedMs={sendingElapsedMs}
              onSend={(targetIds) => void handleSend(targetIds)}
            />
          </section>

          {profilePersona ? (
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <section
                aria-labelledby="session-persona-profile-heading"
                className="custom-scrollbar max-h-[calc(100dvh-8rem)] overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-700 dark:bg-stone-900"
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <h3
                    id="session-persona-profile-heading"
                    className="text-sm font-semibold text-stone-900 dark:text-stone-100"
                  >
                    Persona profile
                  </h3>
                  <button
                    type="button"
                    onClick={() => setProfilePersonaId(null)}
                    className="shrink-0 rounded-full border border-stone-200 px-3 py-1 text-xs font-medium text-stone-600 transition hover:bg-stone-50 hover:text-stone-900 dark:border-stone-600 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
                  >
                    Close
                  </button>
                </div>
                <PersonaDetailContent persona={profilePersona} />
                {personas.length > 1 ? (
                  <div className="mt-6 border-t border-stone-200 pt-4 dark:border-stone-700">
                    <button
                      type="button"
                      onClick={() => setPersonaToRemove(profilePersona)}
                      className="rounded-full border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:border-red-300 hover:bg-red-50 active:bg-red-100 dark:border-red-800 dark:text-red-400 dark:hover:border-red-700 dark:hover:bg-red-950/50"
                    >
                      Remove from session
                    </button>
                  </div>
                ) : null}
              </section>
            </aside>
          ) : null}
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

      <ConfirmDialog
        isOpen={personaToRemove != null}
        title="Remove persona from session?"
        description={
          personaToRemove
            ? `Remove ${personaToRemove.name} from this study's active roster? Future chat and synthesis runs will exclude them. Existing messages and reports will remain in the session.`
            : ""
        }
        confirmLabel="Remove persona"
        isConfirming={isRemovingPersona}
        onConfirm={() => void handleRemovePersona()}
        onCancel={() => {
          if (!isRemovingPersona) {
            setPersonaToRemove(null);
          }
        }}
      />
    </div>
  );
}
