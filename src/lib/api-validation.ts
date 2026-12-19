/**
 * Shared API input validation and error utilities.
 *
 * Why: Next.js route handlers parse untrusted path params, query params, and
 * JSON bodies. Strict validation prevents type confusion, silent coercion
 * (e.g., Number("") === 0 or Number("1.5") crashing PostgreSQL BIGINT queries),
 * and unhandled 500s on malformed payloads.
 * How: Pure helpers with zero runtime dependencies so both routes and unit
 * tests can import them directly.
 */

const CANONICAL_POSITIVE_INT_PATTERN = /^[1-9]\d*$/;
const CANONICAL_NON_NEGATIVE_INT_PATTERN = /^(?:0|[1-9]\d*)$/;

/**
 * Typed HTTP error for domain/validation failures that map cleanly to a status code.
 *
 * Why: Avoids brittle string-matching in API route catch blocks where an
 * unexpected wording change turns a 400/404 into a 500.
 */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Parse a strict positive safe integer ID (>= 1) from a route param or JSON value.
 *
 * Why: `Number(raw)` accepts floats (`1.5`), negatives (`-1`), empty strings (`0`),
 * booleans (`true` -> `1`), `Infinity`, and numbers beyond `MAX_SAFE_INTEGER`,
 * all of which either query the wrong row or trigger PostgreSQL 22P02/22003 500s.
 * How: Accepts safe positive integer numbers or canonical base-10 digit strings.
 */
export function parsePositiveIntId(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw >= 1 ? raw : null;
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!CANONICAL_POSITIVE_INT_PATTERN.test(trimmed)) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
  }

  return null;
}

/**
 * Parse a strict non-negative safe integer (>= 0), e.g. for pagination offsets.
 */
export function parseNonNegativeInt(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw >= 0 ? raw : null;
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!CANONICAL_NON_NEGATIVE_INT_PATTERN.test(trimmed)) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  return null;
}

/**
 * Parse and deduplicate an array of positive integer IDs.
 *
 * Why: Rejects non-arrays or arrays containing any invalid ID instead of
 * silently dropping bad entries or letting PostgreSQL fail on cast/PK errors.
 */
export function parsePositiveIntIdList(
  raw: unknown,
): { ok: true; ids: number[] } | { ok: false } {
  if (!Array.isArray(raw)) {
    return { ok: false };
  }

  const seen = new Set<number>();
  const ids: number[] = [];

  for (const item of raw) {
    const parsed = parsePositiveIntId(item);
    if (parsed === null) {
      return { ok: false };
    }
    if (!seen.has(parsed)) {
      seen.add(parsed);
      ids.push(parsed);
    }
  }

  return { ok: true, ids };
}

/**
 * Parse a request body as a plain JSON object (rejecting malformed JSON, null,
 * arrays, and primitives).
 *
 * Why: Accessing properties or using the `in` operator on `null` or primitive
 * JSON values throws TypeError and produces 500s instead of 400 Bad Request.
 */
export async function readJsonObject(
  request: Request,
): Promise<
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; error: string }
> {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return { ok: false, error: "Invalid JSON body" };
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }

  return { ok: true, body: parsed as Record<string, unknown> };
}

/**
 * Extract the PostgreSQL SQLSTATE error code (e.g. "23503", "23505") if present.
 */
export function getPgErrorCode(error: unknown): string | null {
  if (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
  ) {
    return (error as { code: string }).code;
  }
  return null;
}
