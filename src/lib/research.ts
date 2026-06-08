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
import type { ChatResult, PersonaWithAttributes } from "@/lib/types";

/**
 * Simulate persona responses and synthesize a research summary for one user question.
 *
 * Why: Core research loop — each persona answers independently, then OpenAI summarizes themes.
 * How: Loads session cohort, prompts OpenAI per persona, stores messages, then asks for synthesis.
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

  const summaryContent = await summarizePersonaResponses(
    openai,
    model,
    userQuestion,
    personas,
    personaMessages.map((message, index) => ({
      persona: personas[index],
      content: message.content,
    })),
  );

  const summaryMessage = await insertMessage({
    sessionId,
    role: "assistant",
    content: summaryContent,
  });

  const updatedSession = await updateSessionSummary(sessionId, summaryContent);

  return {
    userMessage,
    personaMessages,
    summaryMessage,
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

async function summarizePersonaResponses(
  openai: ReturnType<typeof getOpenAIClient>,
  model: string,
  question: string,
  personas: PersonaWithAttributes[],
  responses: { persona: PersonaWithAttributes; content: string }[],
): Promise<string> {
  const transcript = responses
    .map(
      ({ persona, content }) =>
        `### ${persona.name}\n${content}`,
    )
    .join("\n\n");

  const response = await openai.chat.completions.create({
    model,
    temperature: 0.4,
    messages: [
      {
        role: "system",
        content: [
          "You are a user research analyst summarizing simulated persona feedback.",
          "Identify themes, agreements, disagreements, risks, and opportunities.",
          "Write clearly for a product team. Use short sections and bullet points when helpful.",
        ].join("\n"),
      },
      {
        role: "user",
        content: [
          `Research question: ${question}`,
          "",
          "Persona responses:",
          transcript,
          "",
          "Summarize the findings across personas.",
        ].join("\n"),
      },
    ],
  });

  return (
    response.choices[0]?.message?.content?.trim() ??
    "No summary could be generated."
  );
}
