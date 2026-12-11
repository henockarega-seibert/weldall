/**
 * The one date-and-time format the admin pages render. A reader compares rows across pages, so the
 * shape and the zone are fixed here rather than by the reader's locale: the stored value is UTC,
 * and a named zone is what stops one event from reading as two moments on two pages.
 */
export const TIMESTAMP_TIME_ZONE = "UTC";

const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "long",
  timeZone: TIMESTAMP_TIME_ZONE,
});

/** The text a reader sees, e.g. `Dec 10, 2026, 11:02:20 AM UTC`. */
export function formatDateTime(value: string | Date): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : dateTimeFormat.format(date);
}

/** The `dateTime` attribute for the same instant, so the machine-readable value matches the text. */
export function dateTimeAttribute(value: string | Date): string | undefined {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
