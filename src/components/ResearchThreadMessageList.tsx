"use client";

import type { RefObject } from "react";

import { MessageContent } from "@/components/MessageContent";
import { PersonaProfileNameButton } from "@/components/PersonaProfileNameButton";
import type { Message, PersonaWithAttributes } from "@/lib/types";

interface ResearchThreadMessageListProps {
  threadScrollRef: RefObject<HTMLDivElement | null>;
  activePersonaId: number;
  activePersona: PersonaWithAttributes | undefined;
  threadMessages: Message[];
  isWaitingInActiveThread: boolean;
  onOpenPersonaProfile?: (personaId: number) => void;
}

/**
 * Scrollable conversation panel for the active persona tab and a live typing status indicator.
 */
export function ResearchThreadMessageList({
  threadScrollRef,
  activePersonaId,
  activePersona,
  threadMessages,
  isWaitingInActiveThread,
  onOpenPersonaProfile,
}: ResearchThreadMessageListProps) {
  return (
    <div
      ref={threadScrollRef}
      role="tabpanel"
      id={`persona-panel-${activePersonaId}`}
      aria-labelledby={`persona-tab-${activePersonaId}`}
      aria-live="polite"
      aria-relevant="additions"
      aria-busy={isWaitingInActiveThread}
      className="custom-scrollbar max-h-[min(32rem,60dvh)] min-h-[16rem] flex-1 space-y-4 overflow-y-auto px-5 py-5"
    >
      {threadMessages.length === 0 && !isWaitingInActiveThread ? (
        <p className="text-sm text-stone-500 dark:text-stone-400">
          Start a conversation with{" "}
          {activePersona && onOpenPersonaProfile ? (
            <PersonaProfileNameButton
              persona={activePersona}
              onOpenProfile={onOpenPersonaProfile}
              className="font-semibold text-stone-700 dark:text-stone-200"
            />
          ) : (
            (activePersona?.name ?? "this persona")
          )}
          . Ask how they would react to an idea, feature, or message.
        </p>
      ) : (
        threadMessages.map((message) => {
          return (
            <article
              key={message.id}
              className={`rounded-xl px-4 py-3 text-sm leading-6 ${
                message.role === "user"
                  ? "ml-8 bg-stone-900 text-white dark:bg-orange-800"
                  : "mr-8 border border-stone-200 bg-stone-50 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
              }`}
            >
              <p
                className={`mb-1 text-xs font-semibold uppercase tracking-wide opacity-70 ${
                  message.role === "user"
                    ? "dark:opacity-100 dark:text-orange-100/90"
                    : "text-stone-600 dark:text-stone-300 dark:opacity-100"
                }`}
              >
                {message.role === "user" ? (
                  "You"
                ) : activePersona && onOpenPersonaProfile ? (
                  <PersonaProfileNameButton
                    persona={activePersona}
                    onOpenProfile={onOpenPersonaProfile}
                    className="uppercase tracking-wide"
                  />
                ) : (
                  activePersona?.name
                )}
              </p>
              <MessageContent
                content={message.content}
                format="plain"
                tone={message.role === "user" ? "dark" : "light"}
              />
            </article>
          );
        })
      )}

      {isWaitingInActiveThread ? (
        <article
          role="status"
          aria-label={`${activePersona?.name ?? "Persona"} is replying`}
          className="mr-8 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm leading-6 text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
        >
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-600 opacity-70 dark:text-stone-300 dark:opacity-100">
            {activePersona && onOpenPersonaProfile ? (
              <PersonaProfileNameButton
                persona={activePersona}
                onOpenProfile={onOpenPersonaProfile}
                className="uppercase tracking-wide"
              />
            ) : (
              (activePersona?.name ?? "Persona")
            )}
          </p>
          <p className="animate-pulse text-stone-500 dark:text-stone-400">
            Thinking of a reply…
          </p>
        </article>
      ) : null}
    </div>
  );
}
