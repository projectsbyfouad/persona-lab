/**
 * Shared-password gate for the personal deployment.
 *
 * Why: The app is not multi-user; Railway env vars hold a single username/password pair.
 * How: HMAC-signed cookie checked in middleware (edge) and set/cleared via auth API routes.
 * Production deployments must set AUTH_USERNAME, AUTH_PASSWORD, and AUTH_SECRET; missing
 * config fails closed (middleware and /api/health return 503).
 * Local development may omit the auth trio for convenience; routes stay open when unset.
 */

export const AUTH_COOKIE_NAME = "persona-lab-auth";

export const SESSION_IDLE_TIMEOUT_SECONDS = 12 * 60 * 60;
const SESSION_IDLE_TIMEOUT_MS = SESSION_IDLE_TIMEOUT_SECONDS * 1000;

export interface SessionClaims {
  sid: string;
  iat: number;
  lastActive: number;
  pwHash: string;
}

/** True when all three auth env vars are set (required in production; optional in local dev). */
export function isAuthEnabled(): boolean {
  return Boolean(
    process.env.AUTH_USERNAME &&
      process.env.AUTH_PASSWORD &&
      process.env.AUTH_SECRET,
  );
}

/**
 * Compare two strings in time that does not depend on where they first differ.
 *
 * Why: A plain === short-circuits on the first mismatched character, which can leak the password one character at a time.
 * How: XOR every byte (padded to the longer length) and fold the differences into one accumulator.
 */
function constantTimeEquals(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  const length = Math.max(left.length, right.length);

  let difference = left.length ^ right.length;
  for (let i = 0; i < length; i++) {
    difference |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }

  return difference === 0;
}

/** Compare submitted credentials to Railway-injected env values. */
export function verifyCredentials(username: string, password: string): boolean {
  const expectedUsername = process.env.AUTH_USERNAME;
  const expectedPassword = process.env.AUTH_PASSWORD;
  if (!expectedUsername || !expectedPassword) {
    return false;
  }

  // Evaluate both comparisons so the timing does not reveal whether the username matched.
  const usernameMatches = constantTimeEquals(username, expectedUsername);
  const passwordMatches = constantTimeEquals(password, expectedPassword);
  return usernameMatches && passwordMatches;
}

async function signPayload(payload: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Short HMAC fingerprint of the configured password so password changes invalidate old sessions. */
async function getPasswordFingerprint(secret: string): Promise<string> {
  const password = process.env.AUTH_PASSWORD ?? "";
  const digest = await signPayload(`pw:${password}`, secret);
  return digest.slice(0, 16);
}

/** Issue a signed session token with a fresh session ID and idle-expiration timestamp. */
export async function createSessionToken(existing?: {
  sid: string;
  iat: number;
}): Promise<string> {
  const secret = process.env.AUTH_SECRET!;
  const now = Date.now();
  const sid = existing?.sid ?? crypto.randomUUID();
  const iat = existing?.iat ?? now;
  const pwHash = await getPasswordFingerprint(secret);
  const payload = `${sid}.${iat}.${now}.${pwHash}`;
  const signature = await signPayload(payload, secret);
  return `${payload}.${signature}`;
}

/**
 * Validate a session token from the auth cookie (edge-safe Web Crypto).
 * Returns the parsed claims if valid and not idle-expired, or null otherwise.
 */
export async function verifySessionToken(
  token: string,
): Promise<SessionClaims | null> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 5) {
    return null;
  }

  const [sid, iatStr, lastActiveStr, pwHash, signature] = parts;
  if (!sid || !iatStr || !lastActiveStr || !pwHash || !signature) {
    return null;
  }

  const payload = `${sid}.${iatStr}.${lastActiveStr}.${pwHash}`;
  const expected = await signPayload(payload, secret);
  if (!constantTimeEquals(signature, expected)) {
    return null;
  }

  const expectedPwHash = await getPasswordFingerprint(secret);
  if (!constantTimeEquals(pwHash, expectedPwHash)) {
    return null;
  }

  const iat = Number(iatStr);
  const lastActive = Number(lastActiveStr);
  if (!Number.isFinite(iat) || !Number.isFinite(lastActive)) {
    return null;
  }

  if (Date.now() - lastActive > SESSION_IDLE_TIMEOUT_MS) {
    return null;
  }

  return { sid, iat, lastActive, pwHash };
}

/** Shared cookie options for setting/clearing the auth session cookie. */
export function getAuthCookieOptions(maxAge = SESSION_IDLE_TIMEOUT_SECONDS) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
