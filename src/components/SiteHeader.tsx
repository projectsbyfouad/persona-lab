import { cookies } from "next/headers";
import Link from "next/link";

import { LogoutButton } from "@/components/LogoutButton";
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
  const showLogout = await (async () => {
    if (!isAuthEnabled()) {
      return false;
    }
    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    return Boolean(token && (await verifySessionToken(token)));
  })();

  return (
    <header className="border-b border-stone-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link href="/" className="group">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-amber-700">
            Persona Lab
          </p>
          <p className="text-sm text-stone-500 group-hover:text-stone-700">
            Synthetic user research
          </p>
        </Link>

        <nav aria-label="Main navigation" className="flex items-center gap-2">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-full px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100 hover:text-stone-900"
            >
              {link.label}
            </Link>
          ))}
          {showLogout ? <LogoutButton /> : null}
        </nav>
      </div>
    </header>
  );
}
