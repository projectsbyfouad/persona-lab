import { GoogleGenAI } from "@google/genai";

import { pqFetch } from "@/lib/pq-fetch";

export type AIProvider = "gemini" | "openai" | "anthropic";
export type AIChatRole = "user" | "assistant";

export interface AIChatMessage {
  role: AIChatRole;
  content: string;
}

export interface GenerateTextOptions {
  /** System instruction that steers persona voice or analyst style. */
  system: string;
  messages: AIChatMessage[];
  maxTokens: number;
  temperature: number;
  /** Request JSON-only output when supported by the selected provider. */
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
const LLM_REQUEST_TIMEOUT_MS = 60_000;

export class AIConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AIConfigurationError";
  }
}

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiClientKey: string | null = null;
let cachedGeminiIsVertex: boolean | null = null;

export function getAIProvider(): AIProvider {
  const provider = (process.env.AI_PROVIDER ?? "gemini").trim().toLowerCase();
  if (provider === "gemini" || provider === "openai" || provider === "anthropic") {
    return provider;
  }
  throw new AIConfigurationError(
    `Invalid AI_PROVIDER "${provider}". Choose gemini, openai, or anthropic.`,
  );
}

export function getAIModel(provider: AIProvider = getAIProvider()): string {
  const configuredModel = process.env.AI_MODEL?.trim();
  if (configuredModel) return configuredModel;

  if (provider === "gemini") {
    return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  }
  if (provider === "openai") {
    return process.env.OPENAI_MODEL?.trim() || "gpt-6-luna";
  }
  return process.env.ANTHROPIC_MODEL?.trim() || "claude-haiku-5-5";
}

function getApiKey(provider: AIProvider): string {
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
  const apiKey =
    provider === "gemini"
      ? geminiApiKey || process.env.VERTEX_API_KEY?.trim()
      : provider === "openai"
        ? process.env.OPENAI_API_KEY?.trim()
        : process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    const variable =
      provider === "gemini"
        ? "GEMINI_API_KEY (or legacy VERTEX_API_KEY)"
        : provider === "openai"
          ? "OPENAI_API_KEY"
          : "ANTHROPIC_API_KEY";
    throw new AIConfigurationError(`${variable} is not set for AI_PROVIDER=${provider}`);
  }
  return apiKey;
}

function getGeminiClient(apiKey: string): GoogleGenAI {
  // GEMINI_API_KEY uses Google AI Studio; the legacy VERTEX_API_KEY uses Vertex.
  const isVertex =
    !process.env.GEMINI_API_KEY?.trim() && Boolean(process.env.VERTEX_API_KEY?.trim());
  if (
    cachedGeminiClient &&
    cachedGeminiClientKey === apiKey &&
    cachedGeminiIsVertex === isVertex
  ) {
    return cachedGeminiClient;
  }

  cachedGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: LLM_REQUEST_TIMEOUT_MS },
    ...(isVertex ? { vertexai: true } : {}),
  });
  cachedGeminiClientKey = apiKey;
  cachedGeminiIsVertex = isVertex;
  return cachedGeminiClient;
}

class ProviderRequestError extends Error {
  status: number;

  constructor(provider: AIProvider, status: number, message: string) {
    super(`${provider} API returned ${status}: ${message}`);
    this.name = "ProviderRequestError";
    this.status = status;
  }
}

function isRetryableError(error: unknown): boolean {
  if (!error) return false;

  const status =
    typeof error === "object" && "status" in error
      ? Number((error as { status?: unknown }).status)
      : NaN;
  if ([429, 502, 503, 504].includes(status)) return true;

  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("fetch failed") ||
    message.includes("econnreset") ||
    message.includes("etimedout") ||
    message.includes("socket hang up") ||
    message.includes("rate limit") ||
    message.includes("resource_exhausted") ||
    message.includes("unavailable") ||
    message.includes("overloaded")
  );
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function readError(response: Response): Promise<string> {
  const body = await response.text();
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: string };
      message?: string;
    };
    return parsed.error?.message ?? parsed.message ?? body;
  } catch {
    return body;
  }
}

function isUnsupportedTemperatureError(status: number, message: string): boolean {
  if (status !== 400) return false;
  const normalized = message.toLowerCase();
  return (
    normalized.includes("temperature") &&
    (normalized.includes("unsupported") || normalized.includes("only the default"))
  );
}

async function generateWithOpenAI(
  apiKey: string,
  model: string,
  options: GenerateTextOptions,
): Promise<GenerateTextMetadataResult> {
  const sendRequest = async (includeTemperature: boolean) =>
    pqFetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(LLM_REQUEST_TIMEOUT_MS),
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: options.system },
          ...options.messages.map(({ role, content }) => ({ role, content })),
        ],
        max_completion_tokens: options.maxTokens,
        ...(includeTemperature ? { temperature: options.temperature } : {}),
        ...(options.json ? { response_format: { type: "json_object" } } : {}),
      }),
    });

  let effectiveTemperature = options.temperature;
  let response = await sendRequest(true);
  if (!response.ok) {
    const errorMessage = await readError(response);
    // Some OpenAI models (e.g. reasoning models) only support the default temperature (1)
    // and return 400 if a custom temperature is sent; retry without it.
    if (isUnsupportedTemperatureError(response.status, errorMessage)) {
      effectiveTemperature = 1;
      response = await sendRequest(false);
      if (!response.ok) {
        throw new ProviderRequestError("openai", response.status, await readError(response));
      }
    } else {
      throw new ProviderRequestError("openai", response.status, errorMessage);
    }
  }
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  return {
    text: data.choices?.[0]?.message?.content?.trim() ?? "",
    model,
    temperature: effectiveTemperature,
    inputTokens: data.usage?.prompt_tokens ?? null,
    outputTokens: data.usage?.completion_tokens ?? null,
  };
}

async function generateWithAnthropic(
  apiKey: string,
  model: string,
  options: GenerateTextOptions,
): Promise<GenerateTextMetadataResult> {
  const response = await pqFetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    signal: AbortSignal.timeout(LLM_REQUEST_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      system: options.system,
      messages: options.messages.map(({ role, content }) => ({ role, content })),
      // Anthropic Messages API requires `max_tokens` (unlike OpenAI's `max_completion_tokens`).
      max_tokens: options.maxTokens,
      temperature: options.temperature,
      ...(options.json
        ? {
            tools: [
              {
                name: "return_json",
                description: "Return the requested response as JSON.",
                input_schema: {
                  type: "object",
                  properties: {},
                  additionalProperties: true,
                },
              },
            ],
            tool_choice: { type: "tool", name: "return_json" },
          }
        : {}),
    }),
  });
  if (!response.ok) {
    throw new ProviderRequestError(
      "anthropic",
      response.status,
      await readError(response),
    );
  }
  const data = (await response.json()) as {
    content?: Array<{ type: string; text?: string; input?: unknown }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const jsonResult = data.content?.find((block) => block.type === "tool_use");
  return {
    text:
      options.json && jsonResult
        ? JSON.stringify(jsonResult.input)
        : data.content
            ?.filter((block) => block.type === "text")
            .map((block) => block.text ?? "")
            .join("")
            .trim() ?? "",
    model,
    temperature: options.temperature,
    inputTokens: data.usage?.input_tokens ?? null,
    outputTokens: data.usage?.output_tokens ?? null,
  };
}

async function generateWithGemini(
  apiKey: string,
  model: string,
  options: GenerateTextOptions,
): Promise<GenerateTextMetadataResult> {
  const client = getGeminiClient(apiKey);
  const response = await client.models.generateContent({
    model,
    contents: options.messages.map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    })),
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
      typeof usage?.promptTokenCount === "number" ? usage.promptTokenCount : null,
    outputTokens:
      typeof usage?.candidatesTokenCount === "number"
        ? usage.candidatesTokenCount
        : null,
  };
}

/** Generate text through the provider selected by AI_PROVIDER. */
export async function generateTextWithMetadata(
  options: GenerateTextOptions,
): Promise<GenerateTextMetadataResult> {
  const provider = getAIProvider();
  const apiKey = getApiKey(provider);
  const model = getAIModel(provider);
  let lastError: unknown;

  for (let attempt = 0; attempt <= DEFAULT_MAX_RETRIES; attempt++) {
    try {
      if (provider === "gemini") {
        return await generateWithGemini(apiKey, model, options);
      }
      if (provider === "openai") {
        return await generateWithOpenAI(apiKey, model, options);
      }
      return await generateWithAnthropic(apiKey, model, options);
    } catch (error) {
      lastError = error;
      if (attempt >= DEFAULT_MAX_RETRIES || !isRetryableError(error)) {
        const message =
          error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
        if (
          message.includes("timeout") ||
          message.includes("timed out") ||
          message.includes("abort")
        ) {
          throw new Error(
            `${provider} request timed out after ${Math.round(LLM_REQUEST_TIMEOUT_MS / 1000)} seconds and ${attempt} retries. Please try again.`,
          );
        }
        throw error;
      }
      const jitter = Math.floor(Math.random() * 200);
      await sleep(INITIAL_RETRY_DELAY_MS * 2 ** attempt + jitter);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`${provider} request failed after retries`);
}

export async function generateText(options: GenerateTextOptions): Promise<string> {
  const result = await generateTextWithMetadata(options);
  return result.text;
}

/** Run an async mapper over items with bounded concurrency (default 3). */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];

  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array<R>(items.length);
  let firstError: { error: unknown } | undefined;
  let nextIndex = 0;

  async function worker() {
    while (true) {
      if (firstError) return;
      const currentIndex = nextIndex;
      nextIndex += 1;
      if (currentIndex >= items.length) return;
      try {
        results[currentIndex] = await mapper(items[currentIndex], currentIndex);
      } catch (error) {
        firstError ??= { error };
      }
    }
  }

  await Promise.all(Array.from({ length: limit }, () => worker()));
  if (firstError) throw firstError.error;
  return results;
}
