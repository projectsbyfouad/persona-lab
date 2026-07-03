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
