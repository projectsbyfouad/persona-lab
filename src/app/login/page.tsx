import { Suspense } from "react";
import type { Metadata } from "next";

import { LoginForm } from "@/components/LoginForm";

export const metadata: Metadata = {
  title: "Sign in — Persona Lab",
};

/**
 * Credential gate for the personal deployment.
 *
 * Why: App routes and APIs require a session cookie issued after env-based login.
 * How: LoginForm posts to /api/auth/login; middleware redirects here when unauthenticated.
 */
export default function LoginPage() {
  return (
    <div className="mx-auto max-w-md px-6 py-16">
      <div className="rounded-2xl border border-stone-200 bg-white p-8 shadow-sm dark:border-stone-700 dark:bg-stone-900">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-honey-bronze dark:text-metallic-gold">
          Persona Lab
        </p>
        <h1 className="mt-3 text-2xl font-semibold text-stone-900 dark:text-stone-100">Sign in</h1>
        <p className="mt-2 text-sm leading-6 text-stone-600 dark:text-stone-400">
          Enter the username and password configured for this deployment.
        </p>

        <div className="mt-6">
          <Suspense fallback={<p className="text-sm text-stone-500 dark:text-stone-400">Loading…</p>}>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
