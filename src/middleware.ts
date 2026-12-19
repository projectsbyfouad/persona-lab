import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import {
  AUTH_COOKIE_NAME,
  createSessionToken,
  getAuthCookieOptions,
  isAuthEnabled,
  verifySessionToken,
} from "@/lib/auth";

/**
 * Redirect unauthenticated visitors away from all app routes and APIs.
 *
 * Why: Credentials live in Railway env vars; only the login page and auth endpoints
 * are public when auth env vars are configured.
 * How: Matcher covers every path except static assets; /login, /api/auth, and /api/health stay open.
 * Icons and manifest are public so bookmarks and favicons work before login.
 * Fails closed in production: if auth env vars are missing, every route returns 503
 * instead of silently exposing personas and research data.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/api/health") {
    return NextResponse.next();
  }

  const isApiRoute = pathname === "/api" || pathname.startsWith("/api/");

  if (!isAuthEnabled()) {
    if (process.env.NODE_ENV === "production") {
      if (isApiRoute) {
        return NextResponse.json(
          { error: "Authentication is not configured for this deployment." },
          { status: 503 },
        );
      }
      return new NextResponse("Authentication is not configured for this deployment.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    return NextResponse.next();
  }

  if (
    pathname === "/login" ||
    pathname === "/api/auth" ||
    pathname.startsWith("/api/auth/")
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (token) {
    const claims = await verifySessionToken(token);
    if (claims) {
      const refreshedToken = await createSessionToken({
        sid: claims.sid,
        iat: claims.iat,
      });
      const response = NextResponse.next();
      response.cookies.set(
        AUTH_COOKIE_NAME,
        refreshedToken,
        getAuthCookieOptions(),
      );
      return response;
    }
  }

  // Return 401 JSON for API routes instead of redirecting to HTML /login, which
  // breaks fetch() JSON parsing and turns POST/PATCH/DELETE into 405s.
  if (isApiRoute) {
    const response = NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
    if (token) {
      response.cookies.set(AUTH_COOKIE_NAME, "", getAuthCookieOptions(0));
    }
    return response;
  }

  const loginUrl = new URL("/login", request.url);
  const callbackPath =
    request.nextUrl.pathname + request.nextUrl.search;
  if (callbackPath !== "/login") {
    loginUrl.searchParams.set("callbackUrl", callbackPath);
  }

  const response = NextResponse.redirect(loginUrl);
  if (token) {
    response.cookies.set(AUTH_COOKIE_NAME, "", getAuthCookieOptions(0));
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest|sitemap.xml|robots.txt).*)",
  ],
};
