import { GoogleGenAI } from "@google/genai";

/**
 * Vertex AI Gemini client for persona simulation and research summarization.
 *
 * Why: Persona Lab uses Gemini on GCP Vertex AI for fictional persona
 * generation, simulated feedback, and cross-persona synthesis.
 * How: Authenticates with a Vertex API key (express mode) via VERTEX_API_KEY
 * and optional GEMINI_MODEL from the environment.
 */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.VERTEX_API_KEY;
  if (!apiKey) {
    throw new Error("VERTEX_API_KEY is not set");
  }

  // vertexai: true routes requests to Vertex AI express mode with an API key
  // instead of the consumer Gemini API (Google AI Studio).
  return new GoogleGenAI({
    vertexai: true,
    apiKey,
  });
}

/**
 * Resolve the Gemini model used for all generation calls.
 *
 * Why: Keeping the model in one place makes Railway/local configuration simple
 * while defaulting to Gemini 3.5 Flash on Vertex AI.
 */
export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL ?? "gemini-3.5-flash";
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
