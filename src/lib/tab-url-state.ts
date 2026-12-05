/**
 * Parse and serialize a single tab selection in URL search parameters.
 *
 * Why: Tab UIs lose React state on refresh; keeping the active tab in the query
 * string survives reloads and matches the `/personas` library pattern.
 */

/**
 * Read a validated tab id from search params, falling back when missing or invalid.
 */
export function parseTabSearchParam<T extends string>(
  searchParams: Pick<URLSearchParams, "get">,
  allowed: readonly T[],
  defaultTab: T,
  paramName = "tab",
): T {
  const raw = searchParams.get(paramName)?.trim().toLowerCase();
  if (!raw) {
    return defaultTab;
  }

  const match = allowed.find((value) => value.toLowerCase() === raw);
  return match ?? defaultTab;
}

/**
 * Clone current search params and set or clear the tab param (omit when default).
 */
export function withTabSearchParam(
  current: URLSearchParams,
  tab: string,
  defaultTab: string,
  paramName = "tab",
): URLSearchParams {
  const next = new URLSearchParams(current.toString());
  if (tab === defaultTab) {
    next.delete(paramName);
  } else {
    next.set(paramName, tab);
  }
  return next;
}