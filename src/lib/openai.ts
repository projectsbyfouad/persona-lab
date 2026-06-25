import OpenAI from "openai";

/**
 * OpenAI client for persona simulation and research summarization.
 *
 * Why: Cloud-hosted LLM replaces local LM Studio for Railway deployment.
 * How: Uses OPENAI_API_KEY and optional OPENAI_MODEL from the environment.
 */
export function getOpenAIClient(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not set");
  }

  return new OpenAI({ apiKey });
}

export function getOpenAIModel(): string {
  return process.env.OPENAI_MODEL ?? "gpt-4o-mini";
}

/**
 * Whether the model requires `max_completion_tokens` instead of `max_tokens`.
 *
 * Why: o-series and GPT-5+ reject `max_tokens` with a 400 invalid_request_error.
 * How: Matches known reasoning / newer model id prefixes (case-insensitive).
 */
export function modelUsesMaxCompletionTokens(model: string): boolean {
  const normalized = model.toLowerCase();
  return (
    /^o\d/.test(normalized) ||
    /^gpt-5/.test(normalized) ||
    /^gpt-4\.1/.test(normalized)
  );
}

/**
 * Whether callers may pass a custom `temperature` to chat completions.
 *
 * Why: Reasoning models only accept the default temperature; custom values 400.
 * How: Same family detection as max-completion-tokens models.
 */
export function modelSupportsCustomTemperature(model: string): boolean {
  return !modelUsesMaxCompletionTokens(model);
}

/**
 * Build the correct completion-length field for chat.completions.create.
 *
 * Why: Token-limit parameter name differs by model generation; reasoning models
 * also need a higher cap because hidden reasoning tokens count toward the limit.
 * How: Returns a single-key object safe to spread into the API request body.
 */
export function completionTokenLimit(
  model: string,
  limit?: number,
): { max_tokens: number } | { max_completion_tokens: number } {
  const usesNewParam = modelUsesMaxCompletionTokens(model);
  const resolvedLimit =
    limit ?? (usesNewParam ? 2000 : 200);

  if (usesNewParam) {
    return { max_completion_tokens: resolvedLimit };
  }

  return { max_tokens: resolvedLimit };
}
