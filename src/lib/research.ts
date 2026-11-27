import {
  generateText,
  generateTextWithMetadata,
  mapWithConcurrency,
} from "@/lib/ai";
import {
  buildPersonaPromptContext,
  getPersonasByIds,
} from "@/lib/personas";
import {
  getSessionTurnContext,
  insertChatTurnPairInTransaction,
  withSessionPersonaLock,
} from "@/lib/sessions";
import {
  completeSynthesisReport,
  claimSynthesisReport,
  createPendingSynthesisReport,
  failSynthesisReport,
  getSynthesisReportById,
  saveSynthesisResponse,
} from "@/lib/synthesis";
import type {
  ChatResult,
  GroupSynthesisResult,
  Message,
  PersonaWithAttributes,
} from "@/lib/types";

export const PERSONA_CHAT_PROMPT_VERSION = "persona-chat-v2";
const AI_CONCURRENCY_LIMIT = 3;

/**
 * Simulate a single persona's reply within one chat thread.
 *
 * Why: Each persona has its own conversation tab instead of a shared broadcast thread.
 * How: Loads lightweight session context + recent thread messages once, prompts the configured AI provider,
 *      and atomically stores the user question, persona reply, and generation metadata.
 */
export async function runResearchTurn(
  sessionId: number,
  userQuestion: string,
  personaId: number,
): Promise<ChatResult> {
  return runMultiPersonaResearchTurn(sessionId, userQuestion, [personaId]);
}

/**
 * Simulate replies from one or more selected personas in parallel (bounded concurrency).
 *
 * Why: Researchers often want to pose the same question to a subset of session personas
 *      without running a full group synthesis report.
 * How: Validates membership once, loads each target persona's recent thread history,
 *      queries the configured AI provider with concurrency limit 3, and persists each (user, persona) pair.
 */
export async function runMultiPersonaResearchTurn(
  sessionId: number,
  userQuestion: string,
  personaIds: number[],
): Promise<ChatResult> {
  const uniquePersonaIds = Array.from(new Set(personaIds));
  if (uniquePersonaIds.length === 0) {
    throw new Error("Select at least one persona");
  }

  const context = await getSessionTurnContext(sessionId, uniquePersonaIds);
  if (!context) {
    throw new Error("Session not found");
  }

  for (const personaId of uniquePersonaIds) {
    if (!context.sessionPersonaIds.includes(personaId)) {
      throw new Error("Persona is not part of this session");
    }
  }

  const personas = await getPersonasByIds(uniquePersonaIds);
  const personaById = new Map(personas.map((persona) => [persona.id, persona]));

  for (const personaId of uniquePersonaIds) {
    if (!personaById.has(personaId)) {
      throw new Error("Persona not found");
    }
  }

  const turnPairs = await mapWithConcurrency(
    uniquePersonaIds,
    AI_CONCURRENCY_LIMIT,
    async (personaId) => {
      const persona = personaById.get(personaId)!;
      return withSessionPersonaLock(sessionId, personaId, async (client) => {
        const latestContext = await getSessionTurnContext(
          sessionId,
          [personaId],
          undefined,
          client,
        );
        if (!latestContext) throw new Error("Session not found");
        if (!latestContext.sessionPersonaIds.includes(personaId)) {
          throw new Error("Persona is not part of this session");
        }
        const threadHistory =
          latestContext.historyByPersonaId.get(personaId) ?? [];
        const simulated = await simulatePersonaResponseWithMetadata(
          persona,
          userQuestion,
          latestContext.session.topic,
          threadHistory,
        );

        return insertChatTurnPairInTransaction(client, {
          sessionId,
          personaId: persona.id,
          userContent: userQuestion,
          personaContent: simulated.content,
          model: simulated.model,
          temperature: simulated.temperature,
          promptVersion: PERSONA_CHAT_PROMPT_VERSION,
          inputTokens: simulated.inputTokens,
          outputTokens: simulated.outputTokens,
        });
      });
    },
  );

  const userMessages = turnPairs.map((pair) => pair.userMessage);
  const personaMessages = turnPairs.map((pair) => pair.personaMessage);

  return {
    userMessage: userMessages[0],
    userMessages,
    personaMessages,
    session: context.session,
  };
}

/**
 * Enqueue a group synthesis run and return the pending report immediately.
 *
 * Why: The UI should not block on N+1 AI calls; processing continues server-side.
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

  const context = await getSessionTurnContext(sessionId, [], 0);
  if (!context) {
    throw new Error("Session not found");
  }

  if (context.sessionPersonaIds.length === 0) {
    throw new Error("No personas in this session");
  }

  const report = await createPendingSynthesisReport({
    sessionId,
    question: trimmedQuestion,
  });

  return { report };
}

/**
 * Run the AI work for a pending synthesis report and persist results.
 *
 * Why: Long-running synthesis must survive page navigation and HTTP timeouts.
 * How: Loads the pending row, queries each persona with bounded concurrency,
 *      synthesizes, then marks completed.
 */
export async function processGroupSynthesis(reportId: number): Promise<void> {
  const queuedReport = await getSynthesisReportById(reportId);
  if (!queuedReport) {
    throw new Error("Synthesis report not found");
  }

  if (!(await claimSynthesisReport(reportId))) return;
  const startedAt = Date.now();
  console.info("[synthesis] started", { reportId, queuedAt: queuedReport.created_at });

  try {
    const existingReport = await getSynthesisReportById(reportId);
    if (!existingReport) throw new Error("Synthesis report not found");
    const context = await getSessionTurnContext(
      existingReport.session_id,
      [],
      0,
    );
    if (!context) {
      throw new Error("Session not found");
    }

    if (context.sessionPersonaIds.length === 0) {
      throw new Error("No personas in this session");
    }

    const personas = await getPersonasByIds(context.sessionPersonaIds);

    const personaResponses = await mapWithConcurrency(
      personas,
      AI_CONCURRENCY_LIMIT,
      async (persona) => {
        const responseStartedAt = Date.now();
        const simulated = await simulatePersonaResponseWithMetadata(
          persona,
          existingReport.question,
          context.session.topic,
          [],
        );

        const response = {
          personaId: persona.id,
          personaName: persona.name,
          content: simulated.content,
          model: simulated.model,
          temperature: simulated.temperature,
          inputTokens: simulated.inputTokens,
          outputTokens: simulated.outputTokens,
        };
        await saveSynthesisResponse(reportId, response);
        console.info("[synthesis] persona response complete", {
          reportId,
          personaId: persona.id,
          elapsedMs: Date.now() - responseStartedAt,
        });
        return response;
      },
    );
    console.info("[synthesis] collecting complete", {
      reportId,
      personaCount: personaResponses.length,
      elapsedMs: Date.now() - startedAt,
    });

    const synthesisStartedAt = Date.now();
    const reportContent = await synthesizePersonaResponses(
      context.session.topic,
      existingReport.question,
      personaResponses,
    );
    console.info("[synthesis] report generated", {
      reportId,
      elapsedMs: Date.now() - synthesisStartedAt,
    });

    await completeSynthesisReport({
      reportId,
      report: reportContent,
      responses: personaResponses.map((response) => ({
        personaId: response.personaId,
        content: response.content,
        model: response.model,
        temperature: response.temperature,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
      })),
    });
    console.info("[synthesis] completed", {
      reportId,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to run group synthesis";
    await failSynthesisReport(reportId, message);
    console.error("[synthesis] failed", {
      reportId,
      elapsedMs: Date.now() - startedAt,
      message,
    });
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

async function simulatePersonaResponseWithMetadata(
  persona: PersonaWithAttributes,
  question: string,
  topic: string | null,
  threadHistory: Message[],
): Promise<{
  content: string;
  model: string;
  temperature: number;
  inputTokens: number | null;
  outputTokens: number | null;
}> {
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
    role: "user" | "assistant";
    content: string;
  }> = [];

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

  const result = await generateTextWithMetadata({
    system: systemPrompt,
    messages: chatMessages,
    maxTokens: 1000,
    temperature: 0.8,
  });

  return {
    content: result.text || "I don't have a strong opinion on that.",
    model: result.model,
    temperature: result.temperature,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
  };
}

async function synthesizePersonaResponses(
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

  const systemPrompt = [
    "You are a user research analyst summarizing simulated persona feedback.",
    "Each persona answered the same research question independently.",
    "Synthesize findings across all personas.",
    "Identify themes, agreements, disagreements, risks, and opportunities.",
    "Write clearly for a product team. Use short sections and bullet points when helpful.",
  ].join("\n");

  const content = await generateText({
    system: systemPrompt,
    messages: [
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
    maxTokens: 2000,
    temperature: 0.4,
  });

  return content || "No synthesis report could be generated.";
}
