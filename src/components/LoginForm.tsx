"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Username/password form that exchanges credentials for an auth cookie.
 *
 * Why: Server-side env vars hold the only valid credentials for this deployment.
 * How: POSTs to /api/auth/login, then reloads callbackUrl so the next request
 *      sees the newly set cookie and middleware resolves the authenticated route.
 */
export function LoginForm() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") ?? "/research";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error ?? "Login failed");
      }

      // A document navigation guarantees that the follow-up request includes the
      // Set-Cookie response from the login route instead of using a stale router tree.
      window.location.replace(getSafeCallbackUrl(callbackUrl));
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "Login failed",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label
          htmlFor="username"
          className="block text-sm font-medium text-stone-700 dark:text-stone-300"
        >
          Username
        </label>
        <input
          id="username"
          name="username"
          type="text"
          autoComplete="username"
          required
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder="your-username"
          className="mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-900 shadow-sm focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-600/20 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="block text-sm font-medium text-stone-700 dark:text-stone-300"
        >
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="••••••••"
          className="mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-900 shadow-sm focus:border-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-600/20 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100"
        />
      </div>

      {error ? (
        <p className="text-sm text-red-600" role="alert">{error}</p>
      ) : null}

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white transition hover:bg-stone-700 active:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
      >
        {isSubmitting ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

function getSafeCallbackUrl(callbackUrl: string): string {
  if (!callbackUrl.startsWith("/") || callbackUrl.startsWith("//")) {
    return "/research";
  }

  const target = new URL(callbackUrl, window.location.origin);
  if (
    target.origin !== window.location.origin ||
    target.pathname === "/login" ||
    target.pathname.startsWith("/api/auth")
  ) {
    return "/research";
  }

  return `${target.pathname}${target.search}${target.hash}`;
}
