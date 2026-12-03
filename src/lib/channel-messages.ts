import type { ChannelTurn, Message } from "@/lib/types";

/**
 * Messages that appear in the session channel (not inside a thread branch).
 *
 * Why: Thread replies are hidden from the main timeline like Slack side threads.
 * How: Keeps rows with null thread_root_id and user/persona roles only.
 */
export function getChannelMessages(messages: Message[]): Message[] {
  return messages.filter(
    (message) =>
      (message.role === "user" || message.role === "persona") &&
      message.thread_root_id == null,
  );
}

/**
 * Count thread replies branching from a channel message (typically a persona reply).
 *
 * Why: Surface "N replies" on channel cards without a separate aggregate table.
 */
export function countThreadReplies(
  messages: Message[],
  threadRootMessageId: number,
): number {
  return messages.filter(
    (message) =>
      message.thread_root_id === threadRootMessageId &&
      message.id !== threadRootMessageId,
  ).length;
}

/**
 * Build channel timeline turns for the main Slack-style feed.
 *
 * Why: Broadcasts use one user row (persona_id null) with child persona replies;
 * legacy per-persona user rows and unattached persona rows remain supported.
 * How: Walks channel messages in order and groups broadcast children by parent_message_id.
 */
export function buildChannelTurns(messages: Message[]): ChannelTurn[] {
  const channel = getChannelMessages(messages);
  const byParentId = new Map<number, Message[]>();

  for (const message of channel) {
    if (message.role !== "persona" || message.parent_message_id == null) {
      continue;
    }
    const parentId = message.parent_message_id;
    const group = byParentId.get(parentId) ?? [];
    group.push(message);
    byParentId.set(parentId, group);
  }

  const consumedPersonaIds = new Set<number>();
  const turns: ChannelTurn[] = [];

  for (const message of channel) {
    if (message.role !== "user") {
      continue;
    }

    if (message.persona_id == null) {
      const replies = byParentId.get(message.id) ?? [];
      for (const reply of replies) {
        consumedPersonaIds.add(reply.id);
      }
      turns.push({ userMessage: message, personaReplies: replies });
      continue;
    }

    const nextPersona = channel.find(
      (candidate) =>
        candidate.role === "persona" &&
        candidate.persona_id === message.persona_id &&
        !consumedPersonaIds.has(candidate.id) &&
        (candidate.parent_message_id == null ||
          candidate.parent_message_id === message.id),
    );

    if (nextPersona) {
      consumedPersonaIds.add(nextPersona.id);
    }

    turns.push({
      userMessage: message,
      personaReplies: nextPersona ? [nextPersona] : [],
    });
  }

  for (const message of channel) {
    if (
      message.role === "persona" &&
      !consumedPersonaIds.has(message.id) &&
      message.parent_message_id == null
    ) {
      turns.push({
        userMessage: {
          ...message,
          id: -message.id,
          role: "user",
          content: "(Earlier reply — question not stored in this format)",
          persona_id: message.persona_id,
        },
        personaReplies: [message],
      });
    }
  }

  turns.sort(
    (a, b) =>
      new Date(a.userMessage.created_at).getTime() -
      new Date(b.userMessage.created_at).getTime(),
  );

  return turns;
}