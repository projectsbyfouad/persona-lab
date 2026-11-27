"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

interface ThemeProviderProps {
  children: React.ReactNode;
}

/**
 * Wraps the app with next-themes so light/dark preference persists in localStorage.
 *
 * Why: Theme must be toggled client-side without a full page reload.
 * How: Applies `class="dark"` on `<html>`; pairs with Tailwind's dark variant in globals.css.
 */
export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      storageKey="theme"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
