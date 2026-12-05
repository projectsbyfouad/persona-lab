"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";

import { parseTabSearchParam, withTabSearchParam } from "@/lib/tab-url-state";

/**
 * Bind an ARIA tablist's selected tab to a URL search param (default `tab`).
 *
 * Why: Refresh and shared links should reopen the same tab without extra local state.
 * How: Derives selection from `useSearchParams` and updates via `router.replace`.
 */
export function useUrlSyncedTab<T extends string>(
  allowed: readonly T[],
  defaultTab: T,
  paramName = "tab",
): readonly [T, (next: T) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const tab = useMemo(
    () => parseTabSearchParam(searchParams, allowed, defaultTab, paramName),
    [searchParams, allowed, defaultTab, paramName],
  );

  const setTab = useCallback(
    (next: T) => {
      if (next === tab) {
        return;
      }

      const nextParams = withTabSearchParam(
        new URLSearchParams(searchParams.toString()),
        next,
        defaultTab,
        paramName,
      );
      const queryString = nextParams.toString();
      const href = queryString ? `${pathname}?${queryString}` : pathname;
      router.replace(href, { scroll: false });
    },
    [defaultTab, paramName, pathname, router, searchParams, tab],
  );

  return [tab, setTab] as const;
}