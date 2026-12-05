/**
 * Stable avatar colors and initials for personas across list and chat UIs.
 */

const AVATAR_COLOR_CLASSES = [
  "bg-orange-100 text-orange-900 dark:bg-orange-900/50 dark:text-orange-200",
  "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200",
  "bg-stone-200 text-stone-800 dark:bg-stone-700 dark:text-stone-100",
  "bg-sky-100 text-sky-900 dark:bg-sky-900/50 dark:text-sky-200",
  "bg-violet-100 text-violet-900 dark:bg-violet-900/50 dark:text-violet-200",
  "bg-rose-100 text-rose-900 dark:bg-rose-900/50 dark:text-rose-200",
  "bg-lime-100 text-lime-800 dark:bg-lime-900/50 dark:text-lime-200",
] as const;

export function getAvatarColorClass(personaId: number): string {
  return AVATAR_COLOR_CLASSES[Math.abs(personaId) % AVATAR_COLOR_CLASSES.length]!;
}

export function getPersonaInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return "?";
  }
  if (words.length === 1) {
    return words[0]!.slice(0, 2).toUpperCase();
  }
  return `${words[0]![0] ?? ""}${words[words.length - 1]![0] ?? ""}`.toUpperCase();
}