/**
 * Shared-password gate for the personal deployment.
 *
 * Why: The app is not multi-user; Railway env vars hold a single username/password pair.
 * How: HMAC-signed cookie checked in middleware (edge) and set/cleared via auth API routes.
 * Auth is skipped when AUTH_USERNAME, AUTH_PASSWORD, or AUTH_SECRET are unset (local dev).
 */

export const AUTH_COOKIE_NAME = "persona-lab-auth";

const SESSION_PAYLOAD = "authenticated";

/** Whether all three auth env vars are present — when false, routes stay open. */
export function isAuthEnabled(): boolean {
  return Boolean(
    process.env.AUTH_USERNAME &&
      process.env.AUTH_PASSWORD &&
      process.env.AUTH_SECRET,
  );
}

/** Compare submitted credentials to Railway-injected env values. */
export function verifyCredentials(username: string, password: string): boolean {
  const expectedUsername = process.env.AUTH_USERNAME;
  const expectedPassword = process.env.AUTH_PASSWORD;
  if (!expectedUsername || !expectedPassword) {
    return false;
  }
  return username === expectedUsername && password === expectedPassword;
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

/** Issue a signed session token for the auth cookie. */
export async function createSessionToken(): Promise<string> {
  const secret = process.env.AUTH_SECRET!;
  const signature = await signPayload(SESSION_PAYLOAD, secret);
  return `${SESSION_PAYLOAD}.${signature}`;
}

/** Validate a session token from the auth cookie (edge-safe Web Crypto). */
export async function verifySessionToken(token: string): Promise<boolean> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    return false;
  }

  const dotIndex = token.lastIndexOf(".");
  if (dotIndex === -1) {
    return false;
  }

  const payload = token.slice(0, dotIndex);
  const signature = token.slice(dotIndex + 1);
  if (payload !== SESSION_PAYLOAD) {
    return false;
  }

  const expected = await signPayload(payload, secret);
  return signature === expected;
}
