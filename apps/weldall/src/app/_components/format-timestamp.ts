/**
 * The admin timestamp, owned by lib/format-date so a server module can import the same format
 * without reaching into the app components.
 */
export {
  TIMESTAMP_TIME_ZONE,
  dateTimeAttribute as timestampDateTime,
  formatDateTime as formatTimestamp,
} from "@/lib/format-date";
