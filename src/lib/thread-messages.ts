import type { Message } from "@/lib/types";

/**
 * Messages in a thread branch opened from a channel persona reply.
 *
 * Why: Side threads are 1:1 with one persona; history excludes the main channel.
 * How: Includes the root message plus rows sharing its thread_root_id.
 */
export function getThreadBranchMessages(
  messages: Message[],
  threadRootId: number,
): Message[] {
  return messages
    .filter(
      (message) =>
        (message.role === "user" || message.role === "persona") &&
        (message.id === threadRootId || message.thread_root_id === threadRootId),
    )
    .sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime() ||
        a.id - b.id,
    );
}

/**
 * @deprecated Per-persona tabs replaced by channel + thread UX; kept for tests.
 */
export function getThreadMessages(
  messages: Message[],
  personaId: number,
): Message[] {
  return messages.filter(
    (message) =>
      (message.role === "user" || message.role === "persona") &&
      message.persona_id === personaId &&
      message.thread_root_id == null,
  );
}

/**
 * Persona id for a thread branch (root must be a persona message).
 */
export function getThreadPersonaId(
  messages: Message[],
  threadRootId: number,
): number | null {
  const root = messages.find((message) => message.id === threadRootId);
  if (!root) {
    return null;
  }
  if (root.role === "persona" && root.persona_id != null) {
    return root.persona_id;
  }
  const branch = getThreadBranchMessages(messages, threadRootId);
  for (const message of branch) {
    if (message.persona_id != null) {
      return message.persona_id;
    }
  }
  return null;
}