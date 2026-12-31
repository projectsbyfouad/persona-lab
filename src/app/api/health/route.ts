import { NextResponse } from "next/server";

import { isAuthEnabled } from "@/lib/auth";

/**
 * Lightweight readiness probe for Railway.
 *
 * Why: Healthchecks must succeed without a session cookie; middleware keeps this path public.
 * How: Verifies required Railway environment variables are present without opening a DB connection on every probe.
 */
export async function GET() {
  if (!process.env.DATABASE_URL?.trim()) {
    return NextResponse.json(
      { ok: false, reason: "DATABASE_URL is not configured" },
      { status: 503 },
    );
  }

  if (!isAuthEnabled()) {
    return NextResponse.json(
      {
        ok: false,
        reason:
          "Authentication is not configured (set AUTH_USERNAME, AUTH_PASSWORD, and AUTH_SECRET)",
      },
      { status: 503 },
    );
  }

  return NextResponse.json({ ok: true });
}