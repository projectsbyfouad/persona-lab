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
import type {
  ChatResult,
  Message,
  PersonaWithAttributes,
  SummarizeResult,
} from "@/lib/types";

/**
 * Simulate persona responses for one user question.
 *
 * Why: Core research loop — each persona answers independently; synthesis is on demand.
 * How: Loads session cohort, prompts OpenAI per persona, stores user and persona messages.
 */
export async function runResearchTurn(
  sessionId: number,
  userQuestion: string,
): Promise<ChatResult> {
  const session = await getSessionById(sessionId);
  if (!session) {
    throw new Error("Session not found");
  }

  if (session.persona_ids.length === 0) {
    throw new Error("Session has no personas");
  }

  const personas = await getPersonasByIds(session.persona_ids);
  if (personas.length === 0) {
    throw new Error("No personas found for this session");
  }

  const userMessage = await insertMessage({
    sessionId,
    role: "user",
    content: userQuestion,
  });

  const openai = getOpenAIClient();
  const model = getOpenAIModel();

  const personaMessages = [];
  for (const persona of personas) {
    const content = await simulatePersonaResponse(
      openai,
      model,
      persona,
      userQuestion,
      session.topic,
    );

    const message = await insertMessage({
      sessionId,
      role: "persona",
      personaId: persona.id,
      content,
    });

    personaMessages.push(message);
  }

  const refreshedSession = await getSessionById(sessionId);
  if (!refreshedSession) {
    throw new Error("Session not found");
  }

  return {
    userMessage,
    personaMessages,
    session: refreshedSession,
  };
}

/**
 * Synthesize a session-wide summary across every user question and persona reply.
 *
 * Why: Researchers request synthesis when ready, not after each turn.
 * How: Builds a transcript from user/persona messages, calls OpenAI, persists on the session.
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
): Promise<string> {
  const response = await openai.chat.completions.create({
    model,
    temperature: 0.8,
    messages: [
      {
        role: "system",
        content: [
          "You are simulating a fictional user persona for synthetic user research.",
          "Stay in character. Answer in first person. Be specific and opinionated.",
          "Do not mention that you are an AI or a simulation.",
          "",
          "Persona profile:",
          buildPersonaPromptContext(persona),
        ].join("\n"),
      },
      {
        role: "user",
        content: [
          topic ? `Research topic: ${topic}` : null,
          `Question: ${question}`,
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ],
  });

  return (
    response.choices[0]?.message?.content?.trim() ??
    "I don't have a strong opinion on that."
  );
}

function formatConversationTranscript(
  messages: Message[],
  personaNames: Map<number, string>,
): string {
  const blocks: string[] = [];

  for (const message of messages) {
    if (message.role === "user") {
      blocks.push(`## Question\n${message.content}`);
      continue;
    }

    if (message.role === "persona") {
      const name =
        personaNames.get(message.persona_id ?? -1) ?? "Unknown persona";
      blocks.push(`### ${name}\n${message.content}`);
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
): Promise<string> {
  const transcript = formatConversationTranscript(messages, personaNames);

  const response = await openai.chat.completions.create({
    model,
    temperature: 0.4,
    messages: [
      {
        role: "system",
        content: [
          "You are a user research analyst summarizing simulated persona feedback.",
          "Synthesize findings across the entire conversation — all questions and persona replies.",
          "Identify themes, agreements, disagreements, risks, and opportunities.",
          "Write clearly for a product team. Use short sections and bullet points when helpful.",
        ].join("\n"),
      },
      {
        role: "user",
        content: [
          topic ? `Research topic: ${topic}` : null,
          "",
          "Full conversation transcript:",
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
