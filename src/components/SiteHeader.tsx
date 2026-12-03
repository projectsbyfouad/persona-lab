import Link from "next/link";
import { cookies } from "next/headers";

import { SiteHeaderNav } from "@/components/SiteHeaderNav";
import {
  AUTH_COOKIE_NAME,
  isAuthEnabled,
  verifySessionToken,
} from "@/lib/auth";

export async function SiteHeader() {
  const authEnabled = isAuthEnabled();
  let isSignedIn = false;

  if (authEnabled) {
    const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
    isSignedIn = Boolean(token && (await verifySessionToken(token)));
  }

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-white/90 shadow-sm backdrop-blur dark:border-stone-800 dark:bg-stone-950/90">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link
          href="/"
          className="group cursor-pointer rounded-lg transition hover:opacity-90 focus-visible:outline-offset-4"
        >
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-orange-700 dark:text-orange-400">
            Persona Lab
          </p>
          <p className="text-sm text-stone-500 transition group-hover:text-stone-700 dark:text-stone-400 dark:group-hover:text-stone-200">
            Synthetic user research
          </p>
        </Link>

        <SiteHeaderNav isSignedIn={isSignedIn} />
      </div>
    </header>
  );
}
