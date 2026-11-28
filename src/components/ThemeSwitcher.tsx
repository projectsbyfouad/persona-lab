"use client";

import { IconMoon, IconSun } from "@tabler/icons-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

/**
 * Toggles between light and dark appearance in the site header.
 *
 * Why: Researchers may prefer dark UI for long sessions; choice should persist across visits.
 * How: Cycles resolved theme via next-themes; icons reflect the active mode after hydration.
 */
export function ThemeSwitcher() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Avoid hydration mismatch — resolvedTheme is unknown until the client mounts.
  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = resolvedTheme === "dark";

  function handleToggle() {
    setTheme(isDark ? "light" : "dark");
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={mounted ? (isDark ? "Switch to light mode" : "Switch to dark mode") : "Toggle color theme"}
      className="rounded-full p-2 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
    >
      {mounted ? (
        isDark ? (
          <IconSun className="size-5" stroke={1.75} aria-hidden />
        ) : (
          <IconMoon className="size-5" stroke={1.75} aria-hidden />
        )
      ) : (
        <span className="inline-block size-5" aria-hidden />
      )}
    </button>
  );
}
