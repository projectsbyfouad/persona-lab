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
