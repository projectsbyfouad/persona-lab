import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import {
  AUTH_COOKIE_NAME,
  isAuthEnabled,
  verifySessionToken,
} from "@/lib/auth";

/**
 * Redirect unauthenticated visitors away from app routes and APIs.
 *
 * Why: Credentials live in Railway env vars; the login page is the only public entry
 * besides the home overview and auth endpoints.
 * How: Matcher covers personas, research, and APIs; auth routes and home stay open.
 */
export async function middleware(request: NextRequest) {
  if (!isAuthEnabled()) {
    return NextResponse.next();
  }

  if (request.nextUrl.pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (token && (await verifySessionToken(token))) {
    return NextResponse.next();
  }

  const loginUrl = new URL("/login", request.url);
  const callbackPath =
    request.nextUrl.pathname + request.nextUrl.search;
  if (callbackPath !== "/login") {
    loginUrl.searchParams.set("callbackUrl", callbackPath);
  }

  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/personas/:path*", "/research/:path*", "/api/:path*"],
};
