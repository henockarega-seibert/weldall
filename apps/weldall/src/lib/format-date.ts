/**
 * The one date-and-time format the admin pages render: the month by name, and a time that always
 * carries seconds, so two rows a few minutes apart never read as the same moment.
 */
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "medium",
});

export function formatDateTime(value: string | Date): string {
  return dateTimeFormat.format(new Date(value));
}
