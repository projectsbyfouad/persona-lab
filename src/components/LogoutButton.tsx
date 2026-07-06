"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Clears the auth cookie and returns the user to the login page.
 */
export function LogoutButton() {
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch {
      setIsLoggingOut(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={isLoggingOut}
      aria-label="Sign out of Persona Lab"
      className="rounded-full px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 hover:text-stone-900 disabled:opacity-60 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100"
    >
      {isLoggingOut ? "Signing out…" : "Sign out"}
    </button>
  );
}
