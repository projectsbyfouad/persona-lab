import Anthropic from "@anthropic-ai/sdk";

/**
 * Anthropic client for persona simulation and research summarization.
 *
 * Why: Persona Lab uses Claude for fictional persona generation, simulated
 * feedback, and cross-persona synthesis in Railway-hosted environments.
 * How: Reads ANTHROPIC_API_KEY and optional ANTHROPIC_MODEL from the environment.
 */
export function getAnthropicClient(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY is not set");
  }

  return new Anthropic({ apiKey });
}

/**
 * Resolve the Claude model used for all generation calls.
 *
 * Why: Keeping the model in one place makes Railway/local configuration simple
 * while defaulting new installs to the requested Claude Sonnet 5 family.
 */
export function getAnthropicModel(): string {
  return process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5";
}

/**
 * Whether callers may pass a custom `temperature` to messages.create.
 *
 * Why: Claude Sonnet 5 and Opus 4.7+ return 400 when temperature is set to a
 * non-default value; omitting the parameter avoids invalid_request_error.
 * How: Matches known model id prefixes (case-insensitive).
 */
export function modelSupportsTemperature(model: string): boolean {
  const normalized = model.toLowerCase();

  return !(
    normalized.includes("claude-sonnet-5") ||
    normalized.includes("claude-opus-4-7") ||
    normalized.includes("claude-opus-4-8") ||
    /^claude-opus-5/.test(normalized)
  );
}

/**
 * Build optional sampling fields for messages.create.
 *
 * Why: Newer Claude models reject temperature; older models still accept it for
 * creative vs. deterministic output. Centralizing here keeps call sites simple.
 * How: Returns a single-key object safe to spread into the API request body.
 */
export function anthropicSamplingParams(
  model: string,
  temperature: number,
): { temperature: number } | Record<string, never> {
  return modelSupportsTemperature(model) ? { temperature } : {};
}

/**
 * Extract plain text from an Anthropic Messages API response.
 *
 * Why: Claude responses can contain multiple content blocks; callers in this app
 * expect one string to store in Postgres and render in the UI.
 * How: Concatenates text blocks and ignores non-text blocks.
 */
export function getAnthropicResponseText(response: {
  content: Array<{ type: string; text?: string }>;
}): string {
  return response.content
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text?.trim())
    .filter((text): text is string => Boolean(text))
    .join("\n\n");
}
