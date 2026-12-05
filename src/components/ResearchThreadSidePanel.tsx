"use client";

import { IconX } from "@tabler/icons-react";
import type { RefObject } from "react";

import { MessageContent } from "@/components/MessageContent";
import { PersonaAvatar, UserChatAvatar } from "@/components/PersonaAvatar";
import { PersonaProfileNameButton } from "@/components/PersonaProfileNameButton";
import {
  ResearchChatComposer,
  type ResearchChatSendPayload,
} from "@/components/ResearchChatComposer";
import { formatChatTimestamp } from "@/lib/format-chat-timestamp";
import { getThreadBranchMessages } from "@/lib/thread-messages";
import type { Message, PersonaWithAttributes } from "@/lib/types";

interface ResearchThreadSidePanelProps {
  className?: string;
  threadScrollRef: RefObject<HTMLDivElement | null>;
  messages: Message[];
  threadRootId: number;
  threadPersona: PersonaWithAttributes | undefined;
  isWaitingInThread: boolean;
  onClose: () => void;
  onOpenPersonaProfile: (personaId: number) => void;
  input: string;
  onInputChange: (value: string) => void;
  isSending: boolean;
  error: string | null;
  elapsedMs: number | null;
  pendingPersonaCount: number;
  onSend: (payload: ResearchChatSendPayload) => void;
}

/**
 * Slack-style side drawer for a 1:1 thread branch opened from a channel persona reply.
 */
export function ResearchThreadSidePanel({
  className = "",
  threadScrollRef,
  messages,
  threadRootId,
  threadPersona,
  isWaitingInThread,
  onClose,
  onOpenPersonaProfile,
  input,
  onInputChange,
  isSending,
  error,
  elapsedMs,
  pendingPersonaCount,
  onSend,
}: ResearchThreadSidePanelProps) {
  const branchMessages = getThreadBranchMessages(messages, threadRootId);
  const replyCount = Math.max(0, branchMessages.length - 1);

  return (
    <section
      aria-labelledby="research-thread-panel-heading"
      className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900 max-lg:h-full max-lg:rounded-none max-lg:border-0 max-lg:shadow-none lg:min-h-[min(36rem,70dvh)] lg:rounded-2xl lg:rounded-l-xl lg:border lg:border-l-2 lg:border-l-stone-200 lg:shadow-sm lg:shadow-md dark:lg:border-l-stone-600 ${className}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 px-4 py-3 dark:border-stone-700">
        <div className="min-w-0">
          <h3
            id="research-thread-panel-heading"
            className="text-base font-bold text-stone-900 dark:text-stone-100"
          >
            Thread
          </h3>
          {threadPersona ? (
            <p className="truncate text-xs text-stone-500 dark:text-stone-400">
              With{" "}
              <PersonaProfileNameButton
                persona={threadPersona}
                onOpenProfile={onOpenPersonaProfile}
                className="text-xs font-medium text-amber-800 dark:text-amber-300"
              />
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close thread"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 active:bg-stone-200 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
        >
          <IconX className="size-5" stroke={1.75} aria-hidden />
        </button>
      </header>

      <div
        ref={threadScrollRef}
        aria-live="polite"
        aria-busy={isWaitingInThread}
        className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-4 py-4"
      >
        <ThreadMessageList
          branchMessages={branchMessages}
          threadPersona={threadPersona}
          replyCount={replyCount}
          onOpenPersonaProfile={onOpenPersonaProfile}
        />

        {isWaitingInThread ? (
          <article
            role="status"
            className="mt-4 flex gap-3"
            aria-label={
              threadPersona
                ? `${threadPersona.name} is replying`
                : "Persona is replying"
            }
          >
            {threadPersona ? (
              <PersonaAvatar
                personaId={threadPersona.id}
                name={threadPersona.name}
                size="md"
              />
            ) : (
              <span
                className="size-9 shrink-0 rounded-lg bg-stone-100 dark:bg-stone-800"
                aria-hidden
              />
            )}
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                {threadPersona ? (
                  <PersonaProfileNameButton
                    persona={threadPersona}
                    onOpenProfile={onOpenPersonaProfile}
                    className="text-sm font-bold"
                  />
                ) : (
                  "Persona"
                )}
              </p>
              <p className="mt-1 animate-pulse text-sm text-stone-500">
                Thinking of a reply…
              </p>
            </div>
          </article>
        ) : null}
      </div>

      <ResearchChatComposer
        appearance="thread-panel"
        mode="thread"
        personas={threadPersona ? [threadPersona] : []}
        threadPersona={threadPersona}
        threadRootId={threadRootId}
        input={input}
        onInputChange={onInputChange}
        isSending={isSending}
        error={error}
        elapsedMs={elapsedMs}
        pendingPersonaCount={pendingPersonaCount}
        onSend={onSend}
      />
    </section>
  );
}

function ThreadMessageRow({
  message,
  threadPersona,
  onOpenPersonaProfile,
}: {
  message: Message;
  threadPersona: PersonaWithAttributes | undefined;
  onOpenPersonaProfile: (personaId: number) => void;
}) {
  const isUser = message.role === "user";

  return (
    <article className="flex gap-3">
      {isUser ? (
        <UserChatAvatar size="md" />
      ) : threadPersona ? (
        <PersonaAvatar
          personaId={threadPersona.id}
          name={threadPersona.name}
          size="md"
        />
      ) : (
        <span
          className="size-9 shrink-0 rounded-lg bg-stone-100 dark:bg-stone-800"
          aria-hidden
        />
      )}
      <div className="min-w-0 flex-1">
        <ThreadMessageHeader
          isUser={isUser}
          threadPersona={threadPersona}
          createdAt={message.created_at}
          onOpenPersonaProfile={onOpenPersonaProfile}
        />
        <div className="mt-0.5 text-sm leading-6 text-stone-800 dark:text-stone-200">
          <MessageContent content={message.content} format="plain" tone="light" />
        </div>
      </div>
    </article>
  );
}

function ThreadMessageList({
  branchMessages,
  threadPersona,
  replyCount,
  onOpenPersonaProfile,
}: {
  branchMessages: Message[];
  threadPersona: PersonaWithAttributes | undefined;
  replyCount: number;
  onOpenPersonaProfile: (personaId: number) => void;
}) {
  if (branchMessages.length === 0) {
    return (
      <p className="text-sm text-stone-500 dark:text-stone-400">
        Follow up with{" "}
        {threadPersona ? threadPersona.name : "this persona"} in private.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {branchMessages.map((message, index) => (
        <div key={message.id}>
          {index === 1 && replyCount > 0 ? (
            <p
              className="mb-5 flex items-center gap-3 text-xs font-medium text-stone-500 dark:text-stone-400"
            >
              <span className="h-px flex-1 bg-stone-200 dark:bg-stone-700" />
              <span>
                {replyCount} {replyCount === 1 ? "reply" : "replies"}
              </span>
              <span className="h-px flex-1 bg-stone-200 dark:bg-stone-700" />
            </p>
          ) : null}
          <ThreadMessageRow
            message={message}
            threadPersona={threadPersona}
            onOpenPersonaProfile={onOpenPersonaProfile}
          />
        </div>
      ))}
    </div>
  );
}

function ThreadMessageHeader({
  isUser,
  threadPersona,
  createdAt,
  onOpenPersonaProfile,
}: {
  isUser: boolean;
  threadPersona: PersonaWithAttributes | undefined;
  createdAt: string;
  onOpenPersonaProfile: (personaId: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="text-sm font-bold text-stone-900 dark:text-stone-100">
        {isUser ? (
          "You"
        ) : threadPersona ? (
          <PersonaProfileNameButton
            persona={threadPersona}
            onOpenProfile={onOpenPersonaProfile}
            className="text-sm font-bold"
          />
        ) : (
          "Persona"
        )}
      </span>
      <time
        dateTime={createdAt}
        className="text-xs text-stone-500 dark:text-stone-400"
      >
        {formatChatTimestamp(createdAt)}
      </time>
    </div>
  );
}