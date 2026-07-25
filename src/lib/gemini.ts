import { GoogleGenAI } from "@google/genai";

/**
 * Gemini client for persona simulation and research summarization.
 *
 * Why: Persona Lab uses Gemini for fictional persona generation, simulated
 * feedback, and cross-persona synthesis in Railway-hosted environments.
 * How: Reads GEMINI_API_KEY and optional GEMINI_MODEL from the environment.
 */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set");
  }

  return new GoogleGenAI({ apiKey });
}

/**
 * Resolve the Gemini model used for all generation calls.
 *
 * Why: Keeping the model in one place makes Railway/local configuration simple
 * while defaulting new installs to a capable Flash model for latency and cost.
 */
export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
}

export type GeminiChatRole = "user" | "assistant";

export interface GeminiChatMessage {
  role: GeminiChatRole;
  content: string;
}

export interface GenerateTextOptions {
  /** System instruction that steers persona voice or analyst style. */
  system: string;
  /** Conversation turns; assistant roles map to Gemini's "model" role. */
  messages: GeminiChatMessage[];
  maxTokens: number;
  temperature: number;
  /**
   * When true, ask Gemini for JSON-only output (persona bulk generation).
   * Why: Avoids fragile markdown fences around JSON.parse.
   */
  json?: boolean;
}

/**
 * Generate plain text (or JSON text) from Gemini for a single completion.
 *
 * Why: Feature modules share one completion path for chat, synthesis, and
 * persona generation while keeping prompt/temperature contracts consistent.
 * How: Maps assistant→model, sets systemInstruction + generation config, returns
 * the concatenated text from the first candidate.
 */
export async function generateText(
  options: GenerateTextOptions,
): Promise<string> {
  const client = getGeminiClient();
  const model = getGeminiModel();

  const contents = options.messages.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.content }],
  }));

  const response = await client.models.generateContent({
    model,
    contents,
    config: {
      systemInstruction: options.system,
      maxOutputTokens: options.maxTokens,
      temperature: options.temperature,
      ...(options.json ? { responseMimeType: "application/json" } : {}),
    },
  });

  return response.text?.trim() ?? "";
}
