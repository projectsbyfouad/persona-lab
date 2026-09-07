"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { LogoutButton } from "@/components/LogoutButton";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";

const links = [
  { href: "/", label: "Home", match: (path: string) => path === "/" },
  {
    href: "/personas",
    label: "Personas",
    match: (path: string) => path.startsWith("/personas"),
  },
  {
    href: "/research",
    label: "Research",
    match: (path: string) => path.startsWith("/research"),
  },
];

interface SiteHeaderNavProps {
  isSignedIn: boolean;
}

function getNavLinkClassName(isActive: boolean): string {
  const base =
    "rounded-full px-4 py-2 text-sm font-medium transition focus-visible:outline-offset-2 min-h-12 min-w-12 inline-flex items-center justify-center md:min-h-0 md:min-w-0";

  if (isActive) {
    return `${base} bg-amber-100 font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200`;
  }

  return `${base} text-stone-700 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100`;
}

/**
 * Client-side navigation with active route highlighting and a mobile drawer.
 *
 * Why: Server components cannot read the current pathname for active states.
 * How: Sticky header links use pill active styling; mobile menu slides in with focus trap.
 */
export function SiteHeaderNav({ isSignedIn }: SiteHeaderNavProps) {
  const pathname = usePathname();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isMobileOpen) {
      return;
    }

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsMobileOpen(false);
        toggleRef.current?.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    menuRef.current?.querySelector<HTMLElement>("a, button")?.focus();

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isMobileOpen]);

  return (
    <>
      <nav aria-label="Main navigation" className="hidden items-center gap-2 md:flex">
        {links.map((link) => {
          const isActive = link.match(pathname);

          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isActive ? "page" : undefined}
              className={getNavLinkClassName(isActive)}
            >
              {link.label}
            </Link>
          );
        })}
        <span className="ml-1 border-l border-stone-200 pl-2 dark:border-stone-700">
          <ThemeSwitcher />
        </span>
        {isSignedIn ? (
          <span className="border-l border-stone-200 pl-2 dark:border-stone-700">
            <LogoutButton />
          </span>
        ) : null}
      </nav>

      <div className="flex items-center gap-2 md:hidden">
        <ThemeSwitcher />
        <button
          ref={toggleRef}
          type="button"
          aria-expanded={isMobileOpen}
          aria-controls="mobile-nav-drawer"
          aria-label={isMobileOpen ? "Close menu" : "Open menu"}
          onClick={() => setIsMobileOpen((open) => !open)}
          className="relative flex size-12 items-center justify-center rounded-full text-stone-700 transition hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
        >
          <span className="sr-only">{isMobileOpen ? "Close menu" : "Open menu"}</span>
          <span
            aria-hidden
            className={`absolute block h-0.5 w-5 bg-current transition-all duration-200 ease-in-out ${
              isMobileOpen ? "translate-y-0 rotate-45" : "-translate-y-1.5"
            }`}
          />
          <span
            aria-hidden
            className={`absolute block h-0.5 w-5 bg-current transition-all duration-200 ease-in-out ${
              isMobileOpen ? "scale-x-0 opacity-0" : "scale-x-100 opacity-100"
            }`}
          />
          <span
            aria-hidden
            className={`absolute block h-0.5 w-5 bg-current transition-all duration-200 ease-in-out ${
              isMobileOpen ? "translate-y-0 -rotate-45" : "translate-y-1.5"
            }`}
          />
        </button>
      </div>

      {isMobileOpen ? (
        <>
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 z-40 bg-stone-900/40 transition-opacity md:hidden dark:bg-black/60"
            onClick={() => setIsMobileOpen(false)}
          />

          <div
            id="mobile-nav-drawer"
            ref={menuRef}
            className="fixed inset-y-0 right-0 z-50 flex w-72 max-w-[85vw] flex-col border-l border-stone-200 bg-white shadow-xl transition-transform duration-200 ease-out md:hidden dark:border-stone-800 dark:bg-stone-950"
          >
            <div className="custom-scrollbar flex-1 overflow-y-auto px-4 py-6">
              <p className="mb-4 text-xs font-medium uppercase tracking-[0.2em] text-amber-700 dark:text-amber-400">
                Menu
              </p>
              <div className="flex flex-col gap-1">
                {links.map((link) => {
                  const isActive = link.match(pathname);

                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      aria-current={isActive ? "page" : undefined}
                      className={`${getNavLinkClassName(isActive)} w-full justify-start`}
                      onClick={() => setIsMobileOpen(false)}
                    >
                      {link.label}
                    </Link>
                  );
                })}
              </div>
            </div>

            {isSignedIn ? (
              <div className="border-t border-stone-200 px-4 py-4 dark:border-stone-800">
                <LogoutButton className="w-full justify-start" />
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </>
  );
}
