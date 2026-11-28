"use client";

import { IconLogout } from "@tabler/icons-react";
import { useState } from "react";

/**
 * Clears the auth cookie and returns the user to the login page.
 *
 * Why: Sign-out is a session-ending action and must be visually distinct from nav links.
 * How: POSTs to /api/auth/logout, then redirects; shows loading and error states.
 */
export function LogoutButton({ className = "" }: { className?: string }) {
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogout() {
    setIsLoggingOut(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        throw new Error("Could not sign out. Please try again.");
      }

      // A document navigation discards protected client-side route state and
      // re-runs middleware after the auth cookie has been cleared.
      window.location.replace("/login");
    } catch (logoutError) {
      setError(
        logoutError instanceof Error ? logoutError.message : "Could not sign out.",
      );
      setIsLoggingOut(false);
    }
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => void handleLogout()}
        disabled={isLoggingOut}
        aria-label="Sign out of Persona Lab"
        className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 hover:text-red-700 active:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60 dark:text-red-400 dark:hover:bg-red-950/50 dark:hover:text-red-300 md:min-h-0"
      >
        <IconLogout className="size-4" stroke={1.75} aria-hidden />
        {isLoggingOut ? "Signing out…" : error ? "Retry sign out" : "Sign out"}
      </button>
      {error ? (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
