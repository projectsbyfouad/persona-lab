import type { KeyboardEvent } from "react";

/**
 * Roving-tabindex keyboard handler for horizontal ARIA tablists (WAI-ARIA Tabs pattern).
 *
 * Why: Screen reader and keyboard users expect Left/Right/Home/End keys to move between
 * `role="tab"` buttons while Tab moves focus into the active tabpanel.
 * How: Resolves the next tab item, invokes `onSelect`, and moves DOM focus to the target button.
 */
export function handleTabListKeyDown<T>(
  event: KeyboardEvent<HTMLElement>,
  items: readonly T[],
  activeIndex: number,
  onSelect: (item: T) => void,
): void {
  if (items.length === 0) {
    return;
  }

  let nextIndex: number | null = null;

  switch (event.key) {
    case "ArrowRight":
    case "ArrowDown":
      nextIndex = (activeIndex + 1) % items.length;
      break;
    case "ArrowLeft":
    case "ArrowUp":
      nextIndex = (activeIndex - 1 + items.length) % items.length;
      break;
    case "Home":
      nextIndex = 0;
      break;
    case "End":
      nextIndex = items.length - 1;
      break;
    default:
      return;
  }

  event.preventDefault();
  const nextItem = items[nextIndex];
  onSelect(nextItem);

  const tablist = event.currentTarget.closest('[role="tablist"]');
  const tabs = tablist?.querySelectorAll<HTMLElement>('[role="tab"]');
  tabs?.[nextIndex]?.focus();
}
