import { GoogleGenAI } from "@google/genai";

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

/**
 * Vertex AI Gemini client for persona simulation and research summarization.
 *
 * Why: Persona Lab uses Gemini on GCP Vertex AI for fictional persona
 * generation, simulated feedback, and cross-persona synthesis.
 * How: Authenticates with a Vertex API key (express mode) via VERTEX_API_KEY
 * and reuses a singleton client instance instead of allocating one per call.
 */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.VERTEX_API_KEY;
  if (!apiKey) {
    throw new Error("VERTEX_API_KEY is not set");
  }

  if (cachedClient && cachedApiKey === apiKey) {
    return cachedClient;
  }

  // vertexai: true routes requests to Vertex AI express mode with an API key
  // instead of the consumer Gemini API (Google AI Studio).
  cachedClient = new GoogleGenAI({
    vertexai: true,
    apiKey,
  });
  cachedApiKey = apiKey;
  return cachedClient;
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

export interface GenerateTextMetadataResult {
  text: string;
  model: string;
  temperature: number;
  inputTokens: number | null;
  outputTokens: number | null;
}

const DEFAULT_MAX_RETRIES = 3;
const INITIAL_RETRY_DELAY_MS = 600;

function isRetryableGeminiError(error: unknown): boolean {
  if (!error) {
    return false;
  }

  const status =
    typeof error === "object" && "status" in error
      ? Number((error as { status?: unknown }).status)
      : NaN;
  if (status === 429 || status === 503 || status === 502 || status === 504) {
    return true;
  }

  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes("429") ||
    message.includes("503") ||
    message.includes("rate limit") ||
    message.includes("resource_exhausted") ||
    message.includes("unavailable") ||
    message.includes("overloaded")
  );
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Generate text and capture model/token metadata with automatic retry on 429/503.
 */
export async function generateTextWithMetadata(
  options: GenerateTextOptions,
): Promise<GenerateTextMetadataResult> {
  const client = getGeminiClient();
  const model = getGeminiModel();

  const contents = options.messages.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.content }],
  }));

  let lastError: unknown;

  for (let attempt = 0; attempt <= DEFAULT_MAX_RETRIES; attempt++) {
    try {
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

      const usage = response.usageMetadata;

      return {
        text: response.text?.trim() ?? "",
        model,
        temperature: options.temperature,
        inputTokens:
          typeof usage?.promptTokenCount === "number"
            ? usage.promptTokenCount
            : null,
        outputTokens:
          typeof usage?.candidatesTokenCount === "number"
            ? usage.candidatesTokenCount
            : null,
      };
    } catch (error) {
      lastError = error;
      if (attempt >= DEFAULT_MAX_RETRIES || !isRetryableGeminiError(error)) {
        throw error;
      }

      const jitter = Math.floor(Math.random() * 200);
      const delay = INITIAL_RETRY_DELAY_MS * 2 ** attempt + jitter;
      await sleep(delay);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Gemini request failed after retries");
}

/**
 * Generate plain text (or JSON text) from Gemini for a single completion.
 *
 * Why: Feature modules share one completion path for chat, synthesis, and
 * persona generation while keeping prompt/temperature contracts consistent.
 */
export async function generateText(
  options: GenerateTextOptions,
): Promise<string> {
  const result = await generateTextWithMetadata(options);
  return result.text;
}

/**
 * Run an async mapper over items with bounded concurrency (default 3).
 *
 * Why: Unbounded Promise.all across large persona cohorts triggers Vertex AI 429s.
 * How: Fixed pool of worker coroutines pulling from a shared index counter.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }

  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      if (currentIndex >= items.length) {
        return;
      }
      results[currentIndex] = await mapper(items[currentIndex], currentIndex);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => worker()));
  return results;
}
