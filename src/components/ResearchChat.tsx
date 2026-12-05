"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PersonaDetailContent } from "@/components/PersonaDetailContent";
import { PersonaProfileNameButton } from "@/components/PersonaProfileNameButton";
import {
  ResearchChatComposer,
  type ResearchChatSendPayload,
} from "@/components/ResearchChatComposer";
import { ResearchChannelMessageList } from "@/components/ResearchChannelMessageList";
import { ResearchSynthesis } from "@/components/ResearchSynthesis";
import { ResearchThreadDrawerShell } from "@/components/ResearchThreadDrawerShell";
import { ResearchThreadSidePanel } from "@/components/ResearchThreadSidePanel";
import { useToast } from "@/components/ToastProvider";
import { useUrlSyncedTab } from "@/hooks/use-url-synced-tab";
import { handleTabListKeyDown } from "@/lib/tab-keyboard";
import { getThreadPersonaId } from "@/lib/thread-messages";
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

/**
 * Reload persisted chat lines after a send whose HTTP response never arrived.
 *
 * Why: The browser can time out while the server is still writing the turn.
 * Dropping the optimistic bubble then hides a message that was actually saved.
 */
async function loadSessionMessages(sessionId: number): Promise<Message[] | null> {
  try {
    const response = await fetch(`/api/sessions/${sessionId}`);
    if (!response.ok) return null;
    const data = (await response.json()) as {
      session?: { messages?: Message[] };
    };
    return data.session?.messages ?? null;
  } catch {
    return null;
  }
}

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
  const [sessionMode, setSessionMode] = useUrlSyncedTab(
    SESSION_MODES,
    "conversations",
  );
  const [activeThreadRootId, setActiveThreadRootId] = useState<number | null>(
    null,
  );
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
  const channelScrollRef = useRef<HTMLDivElement>(null);
  const threadScrollRef = useRef<HTMLDivElement>(null);
  const previousThreadRootRef = useRef<number | null>(null);
  const sendInFlightRef = useRef(false);

  const profilePersona = useMemo(
    () =>
      profilePersonaId != null
        ? personas.find((persona) => persona.id === profilePersonaId)
        : undefined,
    [personas, profilePersonaId],
  );

  const threadPersonaId = useMemo(
    () =>
      activeThreadRootId != null
        ? getThreadPersonaId(messages, activeThreadRootId)
        : null,
    [messages, activeThreadRootId],
  );

  const threadPersona = useMemo(
    () =>
      threadPersonaId != null
        ? personas.find((persona) => persona.id === threadPersonaId)
        : undefined,
    [personas, threadPersonaId],
  );

  useEffect(() => {
    if (
      profilePersonaId != null &&
      !personas.some((persona) => persona.id === profilePersonaId)
    ) {
      setProfilePersonaId(null);
    }
  }, [personas, profilePersonaId]);

  useEffect(() => {
    if (
      activeThreadRootId != null &&
      !messages.some((message) => message.id === activeThreadRootId)
    ) {
      setActiveThreadRootId(null);
    }
  }, [messages, activeThreadRootId]);

  useEffect(() => {
    if (activeThreadRootId == null) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setActiveThreadRootId(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeThreadRootId]);

  const activeModeIndex = SESSION_MODES.indexOf(sessionMode);

  const isChannelSendInFlight =
    isSending && activeThreadRootId == null;
  const isWaitingInThread =
    isSending &&
    activeThreadRootId != null &&
    threadPersonaId != null &&
    pendingPersonaIds.includes(threadPersonaId);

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
    const container = channelScrollRef.current;
    if (!container || activeThreadRootId != null) {
      return;
    }
    container.scrollTo({
      top: container.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, isChannelSendInFlight, activeThreadRootId]);

  useLayoutEffect(() => {
    const container = threadScrollRef.current;
    if (!container || activeThreadRootId == null) {
      return;
    }

    const threadChanged = previousThreadRootRef.current !== activeThreadRootId;
    previousThreadRootRef.current = activeThreadRootId;

    container.scrollTo({
      top: container.scrollHeight,
      behavior: threadChanged ? "instant" : "smooth",
    });
  }, [messages, activeThreadRootId, isWaitingInThread]);

  async function handleSend({
    personaIds,
    threadRootId,
  }: ResearchChatSendPayload) {
    const question = input.trim();
    const uniquePersonaIds = Array.from(new Set(personaIds));
    if (!question || sendInFlightRef.current || uniquePersonaIds.length === 0) {
      return;
    }
    sendInFlightRef.current = true;

    const inThread = threadRootId != null && threadRootId > 0;
    const isBroadcast = !inThread && uniquePersonaIds.length > 1;
    const baseOptimisticId = -Date.now();

    let optimisticMessages: Message[];
    if (inThread) {
      optimisticMessages = [
        {
          id: baseOptimisticId,
          session_id: sessionId,
          role: "user",
          persona_id: uniquePersonaIds[0] ?? null,
          thread_root_id: threadRootId,
          parent_message_id: threadRootId,
          content: question,
          created_at: new Date().toISOString(),
        },
      ];
    } else if (isBroadcast) {
      optimisticMessages = [
        {
          id: baseOptimisticId,
          session_id: sessionId,
          role: "user",
          persona_id: null,
          content: question,
          created_at: new Date().toISOString(),
        },
      ];
    } else {
      optimisticMessages = [
        {
          id: baseOptimisticId,
          session_id: sessionId,
          role: "user",
          persona_id: uniquePersonaIds[0] ?? null,
          content: question,
          created_at: new Date().toISOString(),
        },
      ];
    }

    const optimisticIds = new Set(optimisticMessages.map((msg) => msg.id));

    const startedAt = Date.now();
    setIsSending(true);
    setSendingStartedAt(startedAt);
    setPendingPersonaIds(uniquePersonaIds);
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
            Math.ceil(uniquePersonaIds.length / 3) *
              (CHAT_PROVIDER_TIMEOUT_MS * (CHAT_RETRY_COUNT + 1) +
                INITIAL_RETRY_BACKOFF_BUDGET_MS +
                CHAT_REQUEST_TIMEOUT_BUFFER_MS),
          ),
        ),
        body: JSON.stringify({
          message: question,
          personaIds: uniquePersonaIds,
          threadRootId: inThread ? threadRootId : undefined,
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

      if (inThread) {
        showToast(
          `Received a reply from ${threadPersona?.name ?? "persona"}.`,
          "success",
        );
      } else {
        showToast(
          `Received ${persistedPersonaMessages.length === 1 ? "a reply" : "replies"} from ${persistedPersonaMessages.length} ${persistedPersonaMessages.length === 1 ? "persona" : "personas"}.`,
          "success",
        );
      }
    } catch (submitError) {
      const timedOut =
        submitError instanceof DOMException && submitError.name === "TimeoutError";
      const lostResponse = timedOut || submitError instanceof TypeError;
      const serverMessages = await loadSessionMessages(sessionId);
      const questionLanded =
        serverMessages?.some(
          (message) =>
            message.role === "user" &&
            message.content === question &&
            Date.parse(message.created_at) >= startedAt - 2_000,
        ) ?? false;

      if (serverMessages && questionLanded) {
        setMessages(serverMessages);
      } else if (!lostResponse) {
        setMessages((current) =>
          current.filter((message) => !optimisticIds.has(message.id)),
        );
        setInput((current) => (current ? current : question));
      }

      const failureMessage = timedOut
        ? questionLanded
          ? "The request timed out, but your message was saved. Refresh if replies are still missing before sending again."
          : "The chat request timed out after five minutes. Refresh before sending again in case the reply completed."
        : submitError instanceof Error
          ? submitError.message
          : "Something went wrong";
      setError(failureMessage);
      showToast(failureMessage, "error");
    } finally {
      sendInFlightRef.current = false;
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

  const gridColumns =
    activeThreadRootId != null && profilePersona
      ? "lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,360px)_minmax(260px,280px)]"
      : activeThreadRootId != null || profilePersona
        ? "lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,360px)]"
        : "";

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
      <div
        role="tablist"
        aria-label="Session mode"
        onKeyDown={(event) =>
          handleTabListKeyDown(event, SESSION_MODES, activeModeIndex, setSessionMode)
        }
        className="flex shrink-0 gap-1 border-b border-stone-200 dark:border-stone-700"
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
          className={`grid min-h-0 flex-1 items-stretch gap-6 overflow-hidden ${gridColumns}`}
        >
          <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm dark:border-stone-700 dark:bg-stone-900">
            <div className="shrink-0 border-b border-stone-100 px-4 py-2 dark:border-stone-800">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                  Session channel
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Reply in thread on a persona message for a private follow-up.
                </p>
              </div>
              {personas.length > 0 ? (
                <p className="mt-1 truncate text-xs text-stone-600 dark:text-stone-200">
                  <span className="font-medium text-stone-700 dark:text-stone-100">
                    In session:{" "}
                  </span>
                  {personas.map((persona, index) => (
                    <span key={persona.id}>
                      {index > 0 ? ", " : null}
                      <PersonaProfileNameButton
                        persona={persona}
                        onOpenProfile={setProfilePersonaId}
                        className="text-xs font-medium text-orange-800 dark:text-orange-300"
                      />
                    </span>
                  ))}
                </p>
              ) : null}
            </div>

            <ResearchChannelMessageList
              channelScrollRef={channelScrollRef}
              messages={messages}
              personas={personas}
              pendingPersonaIds={pendingPersonaIds}
              isChannelSendInFlight={isChannelSendInFlight}
              activeThreadRootId={activeThreadRootId}
              onOpenThread={setActiveThreadRootId}
              onOpenPersonaProfile={setProfilePersonaId}
            />

            {activeThreadRootId == null ? (
              <ResearchChatComposer
                mode="channel"
                personas={personas}
                input={input}
                onInputChange={setInput}
                isSending={isSending}
                error={error}
                elapsedMs={sendingElapsedMs}
                pendingPersonaCount={pendingPersonaIds.length}
                onSend={(payload) => void handleSend(payload)}
              />
            ) : null}
          </section>

          {activeThreadRootId != null ? (
            <ResearchThreadDrawerShell>
              <ResearchThreadSidePanel
                threadScrollRef={threadScrollRef}
                messages={messages}
                threadRootId={activeThreadRootId}
                threadPersona={threadPersona}
                isWaitingInThread={isWaitingInThread}
                onClose={() => setActiveThreadRootId(null)}
                onOpenPersonaProfile={setProfilePersonaId}
                input={input}
                onInputChange={setInput}
                isSending={isSending}
                error={error}
                elapsedMs={sendingElapsedMs}
                pendingPersonaCount={pendingPersonaIds.length}
                onSend={(payload) =>
                  void handleSend({
                    ...payload,
                    threadRootId: activeThreadRootId,
                  })
                }
              />
            </ResearchThreadDrawerShell>
          ) : null}

          {profilePersona ? (
            <aside className="flex min-h-0 min-w-0 flex-col lg:max-h-full">
              <section
                aria-labelledby="session-persona-profile-heading"
                className="custom-scrollbar min-h-0 flex-1 overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-700 dark:bg-stone-900"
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
          className="custom-scrollbar min-h-0 flex-1 overflow-y-auto"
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