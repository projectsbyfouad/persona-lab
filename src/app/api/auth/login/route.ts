import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { readJsonObject } from "@/lib/api-validation";
import {
  AUTH_COOKIE_NAME,
  createSessionToken,
  getAuthCookieOptions,
  isAuthEnabled,
  verifyCredentials,
} from "@/lib/auth";
import {
  checkLoginLockout,
  clearLoginAttempts,
  recordFailedLogin,
} from "@/lib/rate-limit";

function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function formatLockoutMessage(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `Too many failed login attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

/**
 * Validate username/password against env vars, enforce rate-limit lockout,
 * rotate the session ID on login, and set the hardened auth cookie.
 */
export async function POST(request: Request) {
  if (!isAuthEnabled()) {
    return NextResponse.json(
      { error: "Authentication is not configured" },
      { status: 503 },
    );
  }

  const parsed = await readJsonObject(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const { body } = parsed;

  if (typeof body.username !== "string" || typeof body.password !== "string") {
    return NextResponse.json(
      { error: "Username and password are required" },
      { status: 400 },
    );
  }

  const username = body.username.trim();
  const password = body.password;

  if (!username || !password) {
    return NextResponse.json(
      { error: "Username and password are required" },
      { status: 400 },
    );
  }

  const clientIp = getClientIp(request);
  const rateLimitKeys = [`ip:${clientIp}`, `user:${username.toLowerCase()}`];

  const lockout = checkLoginLockout(rateLimitKeys);
  if (lockout.locked) {
    return NextResponse.json(
      { error: formatLockoutMessage(lockout.retryAfterSeconds) },
      {
        status: 429,
        headers: { "Retry-After": String(lockout.retryAfterSeconds) },
      },
    );
  }

  if (!verifyCredentials(username, password)) {
    const updatedLockout = recordFailedLogin(rateLimitKeys);
    if (updatedLockout.locked) {
      return NextResponse.json(
        { error: formatLockoutMessage(updatedLockout.retryAfterSeconds) },
        {
          status: 429,
          headers: { "Retry-After": String(updatedLockout.retryAfterSeconds) },
        },
      );
    }

    return NextResponse.json(
      { error: "Invalid username or password" },
      { status: 401 },
    );
  }

  clearLoginAttempts(rateLimitKeys);

  // Issue a fresh session token with a newly generated session ID (rotates session ID on login).
  const token = await createSessionToken();
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  return NextResponse.json({ ok: true });
}
