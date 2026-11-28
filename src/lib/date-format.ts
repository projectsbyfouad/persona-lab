const DATE_TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  month: "2-digit",
  day: "2-digit",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** Format a timestamp in the user's local timezone: MM/DD/YYYY, h:mm AM/PM. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "Unknown date";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return DATE_TIME_FORMATTER.format(date);
}
