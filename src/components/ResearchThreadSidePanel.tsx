"use client";

import type { RefObject } from "react";

import { MessageContent } from "@/components/MessageContent";
import { PersonaProfileNameButton } from "@/components/PersonaProfileNameButton";
import { getThreadBranchMessages } from "@/lib/thread-messages";
import type { Message, PersonaWithAttributes } from "@/lib/types";

interface ResearchThreadSidePanelProps {
  threadScrollRef: RefObject<HTMLDivElement | null>;
  messages: Message[];
  threadRootId: number;
  threadPersona: PersonaWithAttributes | undefined;
  isWaitingInThread: boolean;
  onClose: () => void;
  onOpenPersonaProfile: (personaId: number) => void;
}

/**
 * Side panel for a 1:1 thread branch opened from a channel persona reply.
 */
export function ResearchThreadSidePanel({
  threadScrollRef,
  messages,
  threadRootId,
  threadPersona,
  isWaitingInThread,
  onClose,
  onOpenPersonaProfile,
}: ResearchThreadSidePanelProps) {
  const branchMessages = getThreadBranchMessages(messages, threadRootId);

  return (
    <section
      aria-labelledby="research-thread-panel-heading"
      className="flex max-h-[min(42rem,75dvh)] flex-col rounded-2xl border border-stone-200 bg-white shadow-sm dark:border-stone-700 dark:bg-stone-900"
    >
      <div className="flex items-start justify-between gap-3 border-b border-stone-100 px-4 py-3 dark:border-stone-800">
        <div>
          <h3
            id="research-thread-panel-heading"
            className="text-sm font-semibold text-stone-900 dark:text-stone-100"
          >
            Thread
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {threadPersona ? (
              <>
                With{" "}
                <PersonaProfileNameButton
                  persona={threadPersona}
                  onOpenProfile={onOpenPersonaProfile}
                  className="text-xs font-medium text-orange-800 dark:text-orange-300"
                />
              </>
            ) : (
              "Persona follow-up"
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-full border border-stone-200 px-3 py-1 text-xs font-medium text-stone-600 transition hover:bg-stone-50 dark:border-stone-600 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          Close
        </button>
      </div>

      <div
        ref={threadScrollRef}
        aria-live="polite"
        aria-busy={isWaitingInThread}
        className="custom-scrollbar flex-1 space-y-4 overflow-y-auto px-4 py-4"
      >
        {branchMessages.map((message) => {
          const isUser = message.role === "user";

          return (
            <article
              key={message.id}
              className={`rounded-xl px-4 py-3 text-sm leading-6 ${
                isUser
                  ? "ml-6 bg-stone-900 text-white dark:bg-orange-800"
                  : "mr-6 border border-stone-200 bg-stone-50 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
              }`}
            >
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide opacity-70">
                {isUser ? (
                  "You"
                ) : threadPersona ? (
                  <PersonaProfileNameButton
                    persona={threadPersona}
                    onOpenProfile={onOpenPersonaProfile}
                    className="uppercase tracking-wide"
                  />
                ) : (
                  "Persona"
                )}
              </p>
              <MessageContent
                content={message.content}
                format="plain"
                tone={isUser ? "dark" : "light"}
              />
            </article>
          );
        })}

        {isWaitingInThread ? (
          <article
            role="status"
            className="mr-6 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600 dark:border-stone-700 dark:bg-stone-800"
          >
            <p className="animate-pulse text-stone-500">Thinking of a reply…</p>
          </article>
        ) : null}
      </div>
    </section>
  );
}