/**
 * Allowed income bracket labels for personas and filter sorting.
 *
 * Why: Shared by UI filter code and server-side generation without pulling in AI clients.
 * How: Kept separate from persona-generation.ts so client components avoid pq-fetch/Node TLS.
 */
export const ALLOWED_INCOME_BRACKETS = [
  "<$20k",
  "$20k–$40k",
  "$40k–$60k",
  "$60k–$80k",
  "$80k–$100k",
  "$100k–$150k",
  "$150k–$200k",
  "$200k–$250k",
  "$250k+",
] as const;

export type AllowedIncomeBracket = (typeof ALLOWED_INCOME_BRACKETS)[number];