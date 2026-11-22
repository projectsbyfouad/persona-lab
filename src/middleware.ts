import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import {
  AUTH_COOKIE_NAME,
  isAuthEnabled,
  verifySessionToken,
} from "@/lib/auth";

/**
 * Redirect unauthenticated visitors away from all app routes and APIs.
 *
 * Why: Credentials live in Railway env vars; only the login page and auth endpoints
 * are public when auth env vars are configured.
 * How: Matcher covers every path except static assets; /login and /api/auth stay open.
 * Icons and manifest are public so bookmarks and favicons work before login.
 * Fails closed in production: if auth env vars are missing, every route returns 503
 * instead of silently exposing personas and research data.
 */
export async function middleware(request: NextRequest) {
  if (!isAuthEnabled()) {
    if (process.env.NODE_ENV === "production") {
      return new NextResponse("Authentication is not configured for this deployment.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

  if (pathname === "/login" || pathname.startsWith("/api/auth")) {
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
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|sitemap.xml|robots.txt).*)",
  ],
};
