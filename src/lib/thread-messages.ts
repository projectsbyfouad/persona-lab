import type { Message } from "@/lib/types";

/**
 * Messages belonging to one persona's thread (user questions and that persona's replies).
 *
 * Why: User and persona messages share persona_id as the thread key.
 * How: Filters to user/persona roles where persona_id matches.
 */
export function getThreadMessages(
  messages: Message[],
  personaId: number,
): Message[] {
  return messages.filter(
    (message) =>
      (message.role === "user" || message.role === "persona") &&
      message.persona_id === personaId,
  );
}
