import { getOpenAIClient, getOpenAIModel } from "@/lib/openai";
import {
  buildPersonaPromptContext,
  getPersonasByIds,
} from "@/lib/personas";
import {
  getSessionById,
  insertMessage,
  updateSessionSummary,
} from "@/lib/sessions";
import { getThreadMessages } from "@/lib/thread-messages";
import type {
  ChatResult,
  Message,
  PersonaWithAttributes,
  SummarizeResult,
} from "@/lib/types";

/**
 * Simulate a single persona's reply within one chat thread.
 *
 * Why: Each persona has its own conversation tab instead of a shared broadcast thread.
 * How: Stores a user message tagged to the persona, prompts OpenAI with thread history, stores the reply.
 */
export async function runResearchTurn(
  sessionId: number,
  userQuestion: string,
  personaId: number,
): Promise<ChatResult> {
  const session = await getSessionById(sessionId);
  if (!session) {
    throw new Error("Session not found");
  }

  if (!session.persona_ids.includes(personaId)) {
    throw new Error("Persona is not part of this session");
  }

  const personas = await getPersonasByIds([personaId]);
  const persona = personas[0];
  if (!persona) {
    throw new Error("Persona not found");
  }

  const threadHistory = getThreadMessages(session.messages, personaId);

  const userMessage = await insertMessage({
    sessionId,
    role: "user",
    content: userQuestion,
    personaId,
  });

  const openai = getOpenAIClient();
  const model = getOpenAIModel();

  const content = await simulatePersonaResponse(
    openai,
    model,
    persona,
    userQuestion,
    session.topic,
    threadHistory,
  );

  const personaMessage = await insertMessage({
    sessionId,
    role: "persona",
    personaId: persona.id,
    content,
  });

  const refreshedSession = await getSessionById(sessionId);
  if (!refreshedSession) {
    throw new Error("Session not found");
  }

  return {
    userMessage,
    personaMessages: [personaMessage],
    session: refreshedSession,
  };
}

/**
 * Synthesize a session-wide summary across every persona thread.
 *
 * Why: Researchers request synthesis when ready, not after each turn.
 * How: Builds per-persona transcripts, calls OpenAI, persists on the session.
 */
export async function summarizeConversation(
  sessionId: number,
): Promise<SummarizeResult> {
  const session = await getSessionById(sessionId);
  if (!session) {
    throw new Error("Session not found");
  }

  const researchMessages = session.messages.filter(
    (message) => message.role === "user" || message.role === "persona",
  );

  if (researchMessages.length === 0) {
    throw new Error("No conversation to summarize");
  }

  const personas = await getPersonasByIds(session.persona_ids);
  const personaNames = new Map(
    personas.map((persona) => [persona.id, persona.name]),
  );

  const summaryContent = await summarizeConversationTranscript(
    getOpenAIClient(),
    getOpenAIModel(),
    session.topic,
    researchMessages,
    personaNames,
    session.persona_ids,
  );

  const updatedSession = await updateSessionSummary(sessionId, summaryContent);

  return {
    summary: summaryContent,
    session: updatedSession,
  };
}

async function simulatePersonaResponse(
  openai: ReturnType<typeof getOpenAIClient>,
  model: string,
  persona: PersonaWithAttributes,
  question: string,
  topic: string | null,
  threadHistory: Message[],
): Promise<string> {
  const systemPrompt = [
    "You are simulating a fictional user persona for synthetic user research.",
    "Stay in character. Answer in first person. Be specific and opinionated.",
    "Reply like a casual chat message: 2-4 short sentences, conversational tone.",
    "Do not use headings, bullet lists, or markdown formatting.",
    "Do not mention that you are an AI or a simulation.",
    persona.communication_style
      ? `Communication style: ${persona.communication_style}`
      : null,
    "",
    "Persona profile:",
    buildPersonaPromptContext(persona),
  ]
    .filter((line) => line !== null)
    .join("\n");

  const chatMessages: Array<{
    role: "system" | "user" | "assistant";
    content: string;
  }> = [{ role: "system", content: systemPrompt }];

  for (const message of threadHistory) {
    chatMessages.push({
      role: message.role === "user" ? "user" : "assistant",
      content: message.content,
    });
  }

  const topicPrefix = topic ? `Research topic: ${topic}\n\n` : "";
  chatMessages.push({
    role: "user",
    content: `${topicPrefix}${question}`,
  });

  const response = await openai.chat.completions.create({
    model,
    temperature: 0.8,
    max_tokens: 200,
    messages: chatMessages,
  });

  return (
    response.choices[0]?.message?.content?.trim() ??
    "I don't have a strong opinion on that."
  );
}

function formatConversationTranscript(
  messages: Message[],
  personaNames: Map<number, string>,
  personaIds: number[],
): string {
  const blocks: string[] = [];

  for (const personaId of personaIds) {
    const threadMessages = getThreadMessages(messages, personaId);
    if (threadMessages.length === 0) {
      continue;
    }

    const name = personaNames.get(personaId) ?? "Unknown persona";
    blocks.push(`## ${name}`);

    for (const message of threadMessages) {
      const label = message.role === "user" ? "Researcher" : name;
      blocks.push(`${label}: ${message.content}`);
    }
  }

  if (blocks.length === 0) {
    throw new Error("No conversation to summarize");
  }

  return blocks.join("\n\n");
}

async function summarizeConversationTranscript(
  openai: ReturnType<typeof getOpenAIClient>,
  model: string,
  topic: string | null,
  messages: Message[],
  personaNames: Map<number, string>,
  personaIds: number[],
): Promise<string> {
  const transcript = formatConversationTranscript(
    messages,
    personaNames,
    personaIds,
  );

  const response = await openai.chat.completions.create({
    model,
    temperature: 0.4,
    messages: [
      {
        role: "system",
        content: [
          "You are a user research analyst summarizing simulated persona feedback.",
          "Each persona had a separate conversation thread. Synthesize findings across all threads.",
          "Identify themes, agreements, disagreements, risks, and opportunities.",
          "Write clearly for a product team. Use short sections and bullet points when helpful.",
        ].join("\n"),
      },
      {
        role: "user",
        content: [
          topic ? `Research topic: ${topic}` : null,
          "",
          "Conversation transcripts by persona:",
          transcript,
          "",
          "Summarize the findings across the entire session.",
        ]
          .filter((line) => line !== null)
          .join("\n"),
      },
    ],
  });

  return (
    response.choices[0]?.message?.content?.trim() ??
    "No summary could be generated."
  );
}
