import { ApiError, getPgErrorCode } from "@/lib/api-validation";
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
  deleteChannelBroadcastTurn,
  getSessionMessageById,
  getSessionTurnContext,
  insertChannelBroadcastUserMessage,
  insertChatTurnPairInTransaction,
  insertPersonaReplyInTransaction,
  withSessionPersonaLock,
} from "@/lib/sessions";
import {
  completeSynthesisReport,
  claimSynthesisReport,
  createPendingSynthesisReportForSession,
  failSynthesisReport,
  getSynthesisReportById,
  saveSynthesisResponse,
  SynthesisClaimLostError,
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

export interface MultiPersonaResearchTurnOptions {
  /** When set, message applies only within this thread branch (one persona). */
  threadRootId?: number | null;
}

/**
 * Simulate replies from one or more session personas (channel broadcast or thread branch).
 *
 * Why: Channel default is one user line + all persona replies; threads branch 1:1 from a reply.
 * How: Validates membership, loads channel or thread-scoped history, persists with concurrency 3.
 */
export async function runMultiPersonaResearchTurn(
  sessionId: number,
  userQuestion: string,
  personaIds: number[],
  options: MultiPersonaResearchTurnOptions = {},
): Promise<ChatResult> {
  const uniquePersonaIds = Array.from(new Set(personaIds));
  if (uniquePersonaIds.length === 0) {
    throw new ApiError(400, "Select at least one persona");
  }

  const threadRootId = options.threadRootId ?? null;

  if (threadRootId != null) {
    if (uniquePersonaIds.length !== 1) {
      throw new ApiError(400, "Thread replies target exactly one persona");
    }
    const root = await getSessionMessageById(sessionId, threadRootId);
    if (!root) {
      throw new ApiError(404, "Thread not found");
    }
    // Threads only branch off top-level channel persona replies — never nested
    // off an existing thread reply or a user broadcast message.
    if (
      root.thread_root_id != null ||
      root.role !== "persona" ||
      root.persona_id == null
    ) {
      throw new ApiError(400, "Invalid thread root");
    }
    if (root.persona_id !== uniquePersonaIds[0]) {
      throw new ApiError(400, "Persona does not match this thread");
    }
  }

  const context = await getSessionTurnContext(sessionId, uniquePersonaIds, {
    threadRootId,
  });
  if (!context) {
    throw new ApiError(404, "Session not found");
  }

  for (const personaId of uniquePersonaIds) {
    if (!context.sessionPersonaIds.includes(personaId)) {
      throw new ApiError(400, "Persona is not part of this session");
    }
  }

  const personas = await getPersonasByIds(uniquePersonaIds);
  const personaById = new Map(personas.map((persona) => [persona.id, persona]));

  for (const personaId of uniquePersonaIds) {
    if (!personaById.has(personaId)) {
      throw new ApiError(404, "Persona not found");
    }
  }

  const isChannelBroadcast =
    threadRootId == null && uniquePersonaIds.length > 1;

  let broadcastUserMessage: Message | null = null;
  if (isChannelBroadcast) {
    try {
      broadcastUserMessage = await withSessionPersonaLock(
        sessionId,
        uniquePersonaIds[0]!,
        async (client) =>
          insertChannelBroadcastUserMessage(client, sessionId, userQuestion),
      );
    } catch (error) {
      if (getPgErrorCode(error) === "23503") {
        throw new ApiError(404, "Session not found");
      }
      throw error;
    }
  }

  let turnPairs: Array<{ userMessage: Message; personaMessage: Message }>;
  try {
    turnPairs = await mapWithConcurrency(
      uniquePersonaIds,
      AI_CONCURRENCY_LIMIT,
      async (personaId) => {
        const persona = personaById.get(personaId)!;
        return withSessionPersonaLock(sessionId, personaId, async (client) => {
          const latestContext = await getSessionTurnContext(
            sessionId,
            [personaId],
            {
              threadRootId,
              beforeMessageId: broadcastUserMessage?.id ?? null,
            },
            client,
          );
          if (!latestContext) throw new ApiError(404, "Session not found");
          if (!latestContext.sessionPersonaIds.includes(personaId)) {
            throw new ApiError(400, "Persona is not part of this session");
          }

          if (threadRootId != null) {
            const latestRoot = await getSessionMessageById(
              sessionId,
              threadRootId,
              client,
            );
            if (!latestRoot) {
              throw new ApiError(404, "Thread not found");
            }
          }

          const threadHistory =
            latestContext.historyByPersonaId.get(personaId) ?? [];
          const simulated = await simulatePersonaResponseWithMetadata(
            persona,
            userQuestion,
            latestContext.session.topic,
            threadHistory,
          );

          try {
            if (isChannelBroadcast && broadcastUserMessage) {
              const personaMessage = await insertPersonaReplyInTransaction(
                client,
                {
                  sessionId,
                  personaId: persona.id,
                  parentMessageId: broadcastUserMessage.id,
                  personaContent: simulated.content,
                  model: simulated.model,
                  temperature: simulated.temperature,
                  promptVersion: PERSONA_CHAT_PROMPT_VERSION,
                  inputTokens: simulated.inputTokens,
                  outputTokens: simulated.outputTokens,
                },
              );
              return {
                userMessage: broadcastUserMessage,
                personaMessage,
              };
            }

            return await insertChatTurnPairInTransaction(client, {
              sessionId,
              personaId: persona.id,
              userContent: userQuestion,
              personaContent: simulated.content,
              model: simulated.model,
              temperature: simulated.temperature,
              promptVersion: PERSONA_CHAT_PROMPT_VERSION,
              inputTokens: simulated.inputTokens,
              outputTokens: simulated.outputTokens,
              threadRootId,
              parentMessageId: threadRootId,
            });
          } catch (insertError) {
            if (getPgErrorCode(insertError) === "23503") {
              throw new ApiError(
                404,
                threadRootId != null
                  ? "Session or thread not found"
                  : "Session not found",
              );
            }
            throw insertError;
          }
        });
      },
    );
  } catch (error) {
    if (broadcastUserMessage) {
      try {
        await deleteChannelBroadcastTurn(sessionId, broadcastUserMessage.id);
      } catch (cleanupError) {
        console.error(
          "Failed to roll back channel broadcast after chat error:",
          cleanupError,
        );
      }
    }
    throw error;
  }

  const userMessages = isChannelBroadcast
    ? broadcastUserMessage
      ? [broadcastUserMessage]
      : []
    : turnPairs.map((pair) => pair.userMessage);
  const personaMessages = turnPairs.map((pair) => pair.personaMessage);

  return {
    userMessage: userMessages[0]!,
    userMessages,
    personaMessages,
    session: context.session,
  };
}

/**
 * Enqueue a group synthesis run and return the pending report immediately.
 *
 * Why: The UI should not block on N+1 AI calls; processing continues server-side.
 * How: Atomically checks session existence/personas and creates a pending DB row;
 * callers schedule processGroupSynthesis separately.
 */
export async function startGroupSynthesis(
  sessionId: number,
  question: string,
): Promise<GroupSynthesisResult> {
  const trimmedQuestion = question.trim();
  if (!trimmedQuestion) {
    throw new ApiError(400, "Question is required");
  }

  const report = await createPendingSynthesisReportForSession({
    sessionId,
    question: trimmedQuestion,
  });

  return { report };
}

/**
 * Run the AI work for a pending synthesis report and persist results.
 *
 * Why: Long-running synthesis must survive page navigation and HTTP timeouts.
 * How: Atomically claims the report with a monotonic fencing token (`claimVersion`),
 *      queries each persona with bounded concurrency, synthesizes, then marks completed.
 */
export async function processGroupSynthesis(reportId: number): Promise<void> {
  const claimVersion = await claimSynthesisReport(reportId);
  if (claimVersion === null) return;

  const startedAt = Date.now();

  try {
    const existingReport = await getSynthesisReportById(reportId);
    if (!existingReport) return;

    console.info("[synthesis] started", {
      reportId,
      claimVersion,
      queuedAt: existingReport.created_at,
    });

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
    if (personas.length === 0) {
      throw new Error("No personas in this session");
    }

    const personaResponses = await mapWithConcurrency(
      personas,
      AI_CONCURRENCY_LIMIT,
      async (persona) => {
        const responseStartedAt = Date.now();
        const simulated = await simulatePersonaSynthesisResponseWithMetadata(
          persona,
          existingReport.question,
          context.session.topic,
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
        await saveSynthesisResponse(reportId, response, claimVersion);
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
      claimVersion,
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
      claimVersion,
      elapsedMs: Date.now() - startedAt,
    });
  } catch (error) {
    if (error instanceof SynthesisClaimLostError) {
      console.info("[synthesis] stopped after another worker took the report", {
        reportId,
        claimVersion,
      });
      return;
    }
    const message =
      error instanceof Error ? error.message : "Failed to run group synthesis";
    const markedFailed = await failSynthesisReport(
      reportId,
      message,
      claimVersion,
    );
    if (!markedFailed) {
      console.info(
        "[synthesis] failure ignored because the report claim is no longer active",
        { reportId, claimVersion },
      );
      return;
    }
    console.error("[synthesis] failed", {
      reportId,
      claimVersion,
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

type PersonaSimulationTurn = {
  content: string;
  model: string;
  temperature: number;
  inputTokens: number | null;
  outputTokens: number | null;
};

function buildPersonaSimulationSystemPrompt(
  persona: PersonaWithAttributes,
  mode: "chat" | "synthesis",
): string {
  const modeInstructions =
    mode === "chat"
      ? [
          "Reply like a casual chat message: 2-4 short sentences, conversational tone.",
        ]
      : [
          "This is a one-shot research interview, not casual chat.",
          "Write a thorough, detailed answer in plain paragraphs (aim for roughly 250-500 words).",
          "Cover your immediate reaction, the reasoning behind it, personal context that shapes your view,",
          "concerns or objections, what would win you over or change your mind, and a concrete example from your life.",
        ];

  return [
    "You are simulating a fictional user persona for synthetic user research.",
    "Stay in character. Answer in first person. Be specific and opinionated.",
    ...modeInstructions,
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
}

async function simulatePersonaResponseWithMetadata(
  persona: PersonaWithAttributes,
  question: string,
  topic: string | null,
  threadHistory: Message[],
): Promise<PersonaSimulationTurn> {
  return runPersonaSimulationTurn({
    persona,
    question,
    topic,
    threadHistory,
    mode: "chat",
    maxTokens: 1000,
    temperature: 0.8,
  });
}

/**
 * One-shot persona reply for group synthesis — longer and more interview-like than chat turns.
 */
async function simulatePersonaSynthesisResponseWithMetadata(
  persona: PersonaWithAttributes,
  question: string,
  topic: string | null,
): Promise<PersonaSimulationTurn> {
  return runPersonaSimulationTurn({
    persona,
    question,
    topic,
    threadHistory: [],
    mode: "synthesis",
    maxTokens: 3000,
    temperature: 0.8,
  });
}

async function runPersonaSimulationTurn(input: {
  persona: PersonaWithAttributes;
  question: string;
  topic: string | null;
  threadHistory: Message[];
  mode: "chat" | "synthesis";
  maxTokens: number;
  temperature: number;
}): Promise<PersonaSimulationTurn> {
  const systemPrompt = buildPersonaSimulationSystemPrompt(
    input.persona,
    input.mode,
  );

  const chatMessages: Array<{
    role: "user" | "assistant";
    content: string;
  }> = [];

  for (const message of input.threadHistory) {
    chatMessages.push({
      role: message.role === "user" ? "user" : "assistant",
      content: message.content,
    });
  }

  const topicPrefix = input.topic ? `Session description: ${input.topic}\n\n` : "";
  chatMessages.push({
    role: "user",
    content: `${topicPrefix}${input.question}`,
  });

  const result = await generateTextWithMetadata({
    system: systemPrompt,
    messages: chatMessages,
    maxTokens: input.maxTokens,
    temperature: input.temperature,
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
    "Write clearly for a product team using markdown sections and bullet lists where helpful.",
    // H1 is the report title for markdown export and the PDF download filename.
    "Start with a single markdown H1 title that names this report. Do not use the research question as the title.",
    "Length target: about 1.5-2 printed pages (roughly 750-1000 words). Be substantive, not terse.",
    "Reference personas by name only — never by numeric ID.",
    "Include sections such as: Executive summary, Key themes, Agreement and divergence,",
    "Risks and concerns, Opportunities, and Recommended next steps.",
  ].join("\n");

  const content = await generateText({
    system: systemPrompt,
    messages: [
      {
        role: "user",
        content: [
          topic ? `Session description: ${topic}` : null,
          `Research question: ${question}`,
          "",
          "Individual persona responses:",
          feedbackBlocks.join("\n\n"),
          "",
          "Write the combined synthesis report across all personas at the length target above.",
        ]
          .filter((line) => line !== null)
          .join("\n"),
      },
    ],
    maxTokens: 4500,
    temperature: 0.4,
  });

  return content || "No synthesis report could be generated.";
}
