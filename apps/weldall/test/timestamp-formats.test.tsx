import { describe, expect, it } from "vitest";
import {
  dateTimeAttribute,
  formatDateTime,
  TIMESTAMP_TIME_ZONE,
} from "../src/lib/format-date";
import { formatAuditTimestamp } from "../src/lib/audit-event-labels";
import { formatTimestamp, timestampDateTime } from "../src/app/_components/format-timestamp";

const instant = "2026-12-09T06:37:09.000Z";

describe("S29 one timestamp shape and zone across the admin pages", () => {
  it("renders the same text from the lib owner and the component re-export", () => {
    const text = formatDateTime(instant);

    expect(text).toBe(formatTimestamp(instant));
    expect(text).toContain("UTC");
    expect(text).toContain("2026");
    // The time carries seconds, so two rows a few minutes apart never read as one moment.
    expect(text).toMatch(/\d{1,2}:\d{2}:\d{2}/);
  });

  it("renders audit rows with the same formatter, not a second shape", () => {
    expect(formatAuditTimestamp(instant)).toBe(formatDateTime(instant));
  });

  it("names the zone it prints", () => {
    expect(TIMESTAMP_TIME_ZONE).toBe("UTC");
    expect(formatDateTime(instant).endsWith("UTC")).toBe(true);
  });

  it("keeps the machine-readable attribute matching the printed instant", () => {
    expect(timestampDateTime(instant)).toBe(new Date(instant).toISOString());
    expect(dateTimeAttribute(instant)).toBe(timestampDateTime(instant));
  });

  it("passes an unparseable value through instead of inventing a date", () => {
    expect(formatDateTime("not a date")).toBe("not a date");
    expect(timestampDateTime("not a date")).toBeUndefined();
  });
});
