import type { Message } from "@/lib/types";

export interface PersonaTurnHistoryOptions {
  /** Thread branch to load. Null keeps the main channel. */
  threadRootId?: number | null;
  /**
   * Channel broadcast currently being answered.
   * History includes earlier channel lines and excludes this question, which the
   * prompt appends separately, plus any later broadcast that slipped in.
   */
  beforeMessageId?: number | null;
  /** Max messages kept, newest first, so prompts stay bounded. */
  limit?: number;
}

const DEFAULT_HISTORY_LIMIT = 30;

function isConversationMessage(message: Message): boolean {
  return message.role === "user" || message.role === "persona";
}

function isChannelBroadcastUser(message: Message): boolean {
  return (
    message.role === "user" &&
    message.persona_id == null &&
    (message.thread_root_id ?? null) == null
  );
}

function compareMessages(a: Message, b: Message): number {
  const createdDelta =
    new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  if (createdDelta !== 0) return createdDelta;
  return a.id - b.id;
}

/**
 * Whether a channel message belongs to turns that happened before `beforeMessageId`.
 *
 * Why: Concurrent broadcasts insert the shared user row before persona replies finish.
 * A reply must see earlier questions, not a later broadcast that acquired the lock first.
 * How: User rows compare their own id. Persona replies compare the parent question id
 * so a slow reply to an earlier question is kept even when its id is newer.
 */
function isBeforeChannelCutoff(message: Message, beforeMessageId: number): boolean {
  if (message.role === "user") {
    return message.id < beforeMessageId;
  }
  if (message.parent_message_id != null) {
    return message.parent_message_id < beforeMessageId;
  }
  return message.id < beforeMessageId;
}

function hasPersonaReply(
  messages: Message[],
  broadcastId: number,
  personaId: number,
): boolean {
  return messages.some(
    (message) =>
      message.role === "persona" &&
      message.persona_id === personaId &&
      (message.thread_root_id ?? null) == null &&
      message.parent_message_id === broadcastId,
  );
}

/**
 * Build the prior conversation a persona should see for one chat turn.
 *
 * Why: Channel broadcasts store the question once with a null persona id, so a
 * persona-only history query drops every previous question. Thread branches are
 * separate and must not leak into the channel prompt.
 * How: Channel mode keeps this persona's channel lines plus earlier broadcast
 * questions. While answering broadcast N, lines from N and newer broadcasts are
 * left out. Thread mode keeps the root message and that branch only.
 */
export function buildPersonaTurnHistory(
  messages: Message[],
  personaId: number,
  options: PersonaTurnHistoryOptions = {},
): Message[] {
  const threadRootId = options.threadRootId ?? null;
  const beforeMessageId = options.beforeMessageId ?? null;
  const limit = options.limit ?? DEFAULT_HISTORY_LIMIT;

  const selected =
    threadRootId == null
      ? messages.filter((message) =>
          belongsInChannelHistory(messages, message, personaId, beforeMessageId),
        )
      : messages.filter(
          (message) =>
            isConversationMessage(message) &&
            (message.id === threadRootId ||
              message.thread_root_id === threadRootId) &&
            (message.persona_id === personaId || message.id === threadRootId),
        );

  selected.sort(compareMessages);
  if (limit < 1) return [];
  return selected.slice(-limit);
}

function belongsInChannelHistory(
  messages: Message[],
  message: Message,
  personaId: number,
  beforeMessageId: number | null,
): boolean {
  if (!isConversationMessage(message) || (message.thread_root_id ?? null) != null) {
    return false;
  }

  const ownMessage = message.persona_id === personaId;
  const broadcast = isChannelBroadcastUser(message);
  if (!ownMessage && !broadcast) return false;

  // Hide any unanswered broadcast (even with an earlier id) so an in-flight
  // or about-to-be-rolled-back concurrent broadcast never leaks an orphaned
  // user prompt into another turn's conversation history.
  if (broadcast && !hasPersonaReply(messages, message.id, personaId)) {
    return false;
  }

  if (beforeMessageId != null) {
    return isBeforeChannelCutoff(message, beforeMessageId);
  }

  return true;
}
