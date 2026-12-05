const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "2-digit",
  day: "2-digit",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
};

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat(undefined, DATE_TIME_OPTIONS);

/**
 * Validate an IANA timezone name from the browser before using it server-side.
 */
export function isValidIanaTimeZone(timeZone: string): boolean {
  if (!timeZone.trim()) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Format a timestamp as MM/DD/YYYY, h:mm AM/PM.
 * Uses the runtime default timezone unless `timeZone` is set (e.g. PDF export from the browser).
 */
export function formatDateTime(
  value: string | Date | null | undefined,
  options?: { timeZone?: string },
): string {
  if (!value) return "Unknown date";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown date";

  const timeZone = options?.timeZone?.trim();
  const formatter =
    timeZone && isValidIanaTimeZone(timeZone)
      ? new Intl.DateTimeFormat(undefined, { ...DATE_TIME_OPTIONS, timeZone })
      : DATE_TIME_FORMATTER;

  return formatter.format(date);
}
