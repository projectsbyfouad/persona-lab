import Link from "next/link";
import { cookies } from "next/headers";

import { LogoutButton } from "@/components/LogoutButton";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import {
  AUTH_COOKIE_NAME,
  isAuthEnabled,
  verifySessionToken,
} from "@/lib/auth";

const links = [
  { href: "/", label: "Home" },
  { href: "/personas", label: "Personas" },
  { href: "/research", label: "Research" },
];

export async function SiteHeader() {
  const authEnabled = isAuthEnabled();
  let isSignedIn = false;

  if (authEnabled) {
    const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
    isSignedIn = Boolean(token && (await verifySessionToken(token)));
  }

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-white/90 backdrop-blur dark:border-stone-800 dark:bg-stone-950/90">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link href="/" className="group">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-amber-700 dark:text-amber-400">
            Persona Lab
          </p>
          <p className="text-sm text-stone-500 group-hover:text-stone-700 dark:text-stone-400 dark:group-hover:text-stone-200">
            Synthetic user research
          </p>
        </Link>

        <nav aria-label="Main navigation" className="flex items-center gap-2">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-full px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            >
              {link.label}
            </Link>
          ))}
          <span className="ml-1 border-l border-stone-200 pl-2 dark:border-stone-700">
            <ThemeSwitcher />
          </span>
          {isSignedIn ? (
            <span className="border-l border-stone-200 pl-2 dark:border-stone-700">
              <LogoutButton />
            </span>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
