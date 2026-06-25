import {
  completionTokenLimit,
  getOpenAIClient,
  getOpenAIModel,
  modelSupportsCustomTemperature,
} from "@/lib/openai";
import {
  buildPersonaPromptContext,
  getPersonasByIds,
} from "@/lib/personas";
import { getSessionById, insertMessage } from "@/lib/sessions";
import {
  completeSynthesisReport,
  createPendingSynthesisReport,
  failSynthesisReport,
  getSynthesisReportById,
  synthesisReportNeedsProcessing,
  updateSynthesisReportStatus,
} from "@/lib/synthesis";
import { getThreadMessages } from "@/lib/thread-messages";
import type {
  ChatResult,
  GroupSynthesisResult,
  Message,
  PersonaWithAttributes,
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
 * Enqueue a group synthesis run and return the pending report immediately.
 *
 * Why: The UI should not block on N+1 OpenAI calls; processing continues server-side.
 * How: Creates a pending DB row; callers schedule processGroupSynthesis separately.
 */
export async function startGroupSynthesis(
  sessionId: number,
  question: string,
): Promise<GroupSynthesisResult> {
  const trimmedQuestion = question.trim();
  if (!trimmedQuestion) {
    throw new Error("Question is required");
  }

  const session = await getSessionById(sessionId);
  if (!session) {
    throw new Error("Session not found");
  }

  if (session.persona_ids.length === 0) {
    throw new Error("No personas in this session");
  }

  const report = await createPendingSynthesisReport({
    sessionId,
    question: trimmedQuestion,
  });

  return { report };
}

/**
 * Run the OpenAI work for a pending synthesis report and persist results.
 *
 * Why: Long-running synthesis must survive page navigation and HTTP timeouts.
 * How: Loads the pending row, queries each persona, synthesizes, then marks completed.
 */
export async function processGroupSynthesis(reportId: number): Promise<void> {
  const existingReport = await getSynthesisReportById(reportId);
  if (!existingReport) {
    throw new Error("Synthesis report not found");
  }

  if (
    existingReport.status !== "pending" &&
    !(existingReport.status === "processing" &&
      synthesisReportNeedsProcessing(existingReport))
  ) {
    return;
  }

  await updateSynthesisReportStatus(reportId, "processing");

  try {
    const session = await getSessionById(existingReport.session_id);
    if (!session) {
      throw new Error("Session not found");
    }

    if (session.persona_ids.length === 0) {
      throw new Error("No personas in this session");
    }

    const personas = await getPersonasByIds(session.persona_ids);
    const openai = getOpenAIClient();
    const model = getOpenAIModel();

    const personaResponses = await Promise.all(
      personas.map(async (persona) => {
        const content = await simulatePersonaResponse(
          openai,
          model,
          persona,
          existingReport.question,
          session.topic,
          [],
        );

        return {
          personaId: persona.id,
          personaName: persona.name,
          content,
        };
      }),
    );

    const reportContent = await synthesizePersonaResponses(
      openai,
      model,
      session.topic,
      existingReport.question,
      personaResponses,
    );

    await completeSynthesisReport({
      reportId,
      report: reportContent,
      responses: personaResponses.map((response) => ({
        personaId: response.personaId,
        content: response.content,
      })),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to run group synthesis";
    await failSynthesisReport(reportId, message);
    throw error;
  }
}

/**
 * Run a one-shot group synthesis synchronously (legacy helper for tests/scripts).
 */
export async function runGroupSynthesis(
  sessionId: number,
  question: string,
): Promise<GroupSynthesisResult> {
  const { report } = await startGroupSynthesis(sessionId, question);
  await processGroupSynthesis(report.id);

  const completedReport = await getSynthesisReportById(report.id);
  if (!completedReport || completedReport.status !== "completed") {
    throw new Error(
      completedReport?.error_message ?? "Failed to run group synthesis",
    );
  }

  return { report: completedReport };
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
    ...(modelSupportsCustomTemperature(model) ? { temperature: 0.8 } : {}),
    ...completionTokenLimit(model),
    messages: chatMessages,
  });

  return (
    response.choices[0]?.message?.content?.trim() ??
    "I don't have a strong opinion on that."
  );
}

async function synthesizePersonaResponses(
  openai: ReturnType<typeof getOpenAIClient>,
  model: string,
  topic: string | null,
  question: string,
  personaResponses: Array<{
    personaId: number;
    personaName: string;
    content: string;
  }>,
): Promise<string> {
  const feedbackBlocks = personaResponses.map(
    (response) => `## ${response.personaName}\n${response.content}`,
  );

  const response = await openai.chat.completions.create({
    model,
    ...(modelSupportsCustomTemperature(model) ? { temperature: 0.4 } : {}),
    messages: [
      {
        role: "system",
        content: [
          "You are a user research analyst summarizing simulated persona feedback.",
          "Each persona answered the same research question independently.",
          "Synthesize findings across all personas.",
          "Identify themes, agreements, disagreements, risks, and opportunities.",
          "Write clearly for a product team. Use short sections and bullet points when helpful.",
        ].join("\n"),
      },
      {
        role: "user",
        content: [
          topic ? `Research topic: ${topic}` : null,
          `Research question: ${question}`,
          "",
          "Individual persona responses:",
          feedbackBlocks.join("\n\n"),
          "",
          "Write a combined synthesis report across all personas.",
        ]
          .filter((line) => line !== null)
          .join("\n"),
      },
    ],
  });

  return (
    response.choices[0]?.message?.content?.trim() ??
    "No synthesis report could be generated."
  );
}
