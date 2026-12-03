"use client";

import type { RefObject } from "react";

import { MessageContent } from "@/components/MessageContent";
import { PersonaProfileNameButton } from "@/components/PersonaProfileNameButton";
import { buildChannelTurns, countThreadReplies } from "@/lib/channel-messages";
import type { Message, PersonaWithAttributes } from "@/lib/types";

interface ResearchChannelMessageListProps {
  channelScrollRef: RefObject<HTMLDivElement | null>;
  messages: Message[];
  personas: PersonaWithAttributes[];
  pendingPersonaIds: number[];
  isChannelSendInFlight: boolean;
  activeThreadRootId: number | null;
  onOpenThread: (threadRootMessageId: number) => void;
  onOpenPersonaProfile: (personaId: number) => void;
}

function formatMessageMetadata(message: Message): string | null {
  if (message.role !== "persona") {
    return null;
  }

  const parts: string[] = [];
  if (message.model) {
    parts.push(message.model);
  }
  if (typeof message.temperature === "number") {
    parts.push(`temp ${message.temperature}`);
  }
  if (message.prompt_version) {
    parts.push(message.prompt_version);
  }
  if (
    typeof message.input_tokens === "number" ||
    typeof message.output_tokens === "number"
  ) {
    const inTok = message.input_tokens ?? "?";
    const outTok = message.output_tokens ?? "?";
    parts.push(`${inTok}→${outTok} tok`);
  }

  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Main session channel timeline: one feed with grouped persona replies per question.
 */
export function ResearchChannelMessageList({
  channelScrollRef,
  messages,
  personas,
  pendingPersonaIds,
  isChannelSendInFlight,
  activeThreadRootId,
  onOpenThread,
  onOpenPersonaProfile,
}: ResearchChannelMessageListProps) {
  const personaById = new Map(personas.map((persona) => [persona.id, persona]));
  const channelTurns = buildChannelTurns(messages);

  return (
    <div
      ref={channelScrollRef}
      aria-label="Session channel"
      aria-live="polite"
      aria-relevant="additions"
      aria-busy={isChannelSendInFlight}
      className="custom-scrollbar max-h-[min(32rem,60dvh)] min-h-[16rem] flex-1 space-y-6 overflow-y-auto px-5 py-5"
    >
      {channelTurns.length === 0 && !isChannelSendInFlight ? (
        <p className="text-sm text-stone-500 dark:text-stone-400">
          This is your research channel. Messages go to everyone in the
          session; reply in thread on a persona&apos;s answer for a private
          follow-up.
        </p>
      ) : null}

      {isChannelSendInFlight && channelTurns.length === 0 ? (
        <motionTurn className="space-y-3">
          {personas
            .filter((persona) => pendingPersonaIds.includes(persona.id))
            .map((persona) => (
              <article
                key={persona.id}
                role="status"
                className="mr-4 rounded-xl border border-dashed border-stone-200 bg-stone-50/80 px-4 py-3 text-sm sm:mr-12 dark:border-stone-700 dark:bg-stone-800/80"
              >
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">
                  {persona.name}
                </p>
                <p className="animate-pulse text-stone-500">Thinking of a reply…</p>
              </article>
            ))}
        </motionTurn>
      ) : null}

      {channelTurns.map((turn) => {
        const isBroadcast = turn.userMessage.persona_id == null;
        const showUserBubble = isBroadcast || turn.userMessage.id > 0;

        return (
          <motionTurn
            key={turn.userMessage.id}
            className="space-y-3 border-b border-stone-100 pb-6 last:border-b-0 last:pb-0 dark:border-stone-800"
          >
            {showUserBubble ? (
              <article className="ml-4 rounded-xl bg-stone-900 px-4 py-3 text-sm leading-6 text-white sm:ml-12 dark:bg-orange-900">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide opacity-70">
                  You
                  {isBroadcast ? (
                    <span className="ml-2 font-normal normal-case opacity-80">
                      · everyone
                    </span>
                  ) : null}
                </p>
                <MessageContent content={turn.userMessage.content} format="plain" tone="dark" />
              </article>
            ) : null}

            <motionTurn className="space-y-3">
              {turn.personaReplies.map((reply) => {
                const persona =
                  reply.persona_id != null
                    ? personaById.get(reply.persona_id)
                    : undefined;
                const threadCount = countThreadReplies(messages, reply.id);
                const isThreadOpen = activeThreadRootId === reply.id;
                const metadataLabel = formatMessageMetadata(reply);

                return (
                  <article
                    key={reply.id}
                    className={`mr-4 rounded-xl border px-4 py-3 text-sm leading-6 sm:mr-12 ${
                      isThreadOpen
                        ? "border-orange-400 bg-orange-50/80 text-stone-800 dark:border-orange-700 dark:bg-orange-950/40 dark:text-stone-200"
                        : "border-stone-200 bg-stone-50 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                    }`}
                  >
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide opacity-70">
                      {persona ? (
                        <PersonaProfileNameButton
                          persona={persona}
                          onOpenProfile={onOpenPersonaProfile}
                          className="uppercase tracking-wide"
                        />
                      ) : (
                        "Persona"
                      )}
                    </p>
                    <MessageContent content={reply.content} format="plain" tone="light" />
                    {metadataLabel ? (
                      <p className="mt-2 border-t border-stone-200/80 pt-1.5 font-mono text-[11px] text-stone-400 dark:border-stone-700 dark:text-stone-500">
                        {metadataLabel}
                      </p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenThread(reply.id)}
                        aria-current={isThreadOpen ? "true" : undefined}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                          isThreadOpen
                            ? "border-orange-500 bg-orange-100 text-orange-900 dark:border-orange-600 dark:bg-orange-900/50 dark:text-orange-100"
                            : "border-stone-200 text-stone-600 hover:border-orange-300 hover:text-orange-800 dark:border-stone-600 dark:text-stone-400 dark:hover:border-orange-700 dark:hover:text-orange-200"
                        }`}
                      >
                        {threadCount > 0
                          ? `${threadCount} ${threadCount === 1 ? "reply" : "replies"}`
                          : "Reply in thread"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </motionTurn>

            {isChannelSendInFlight &&
            isBroadcast &&
            turn === channelTurns[channelTurns.length - 1] ? (
              <div className="space-y-3">
                {personas
                  .filter((persona) => pendingPersonaIds.includes(persona.id))
                  .map((persona) => (
                    <article
                      key={persona.id}
                      role="status"
                      aria-label={`${persona.name} is replying`}
                      className="mr-4 rounded-xl border border-dashed border-stone-200 bg-stone-50/80 px-4 py-3 text-sm text-stone-600 sm:mr-12 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-400"
                    >
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide opacity-70">
                        {persona.name}
                      </p>
                      <p className="animate-pulse">Thinking of a reply…</p>
                    </article>
                  ))}
              </div>
            ) : null}
          </motionTurn>
        );
      })}
    </div>
  );
}

/** Avoid extra DOM noise — plain fragment substitute for grouping. */
function motionTurn({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}