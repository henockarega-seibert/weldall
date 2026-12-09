import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AUDIT_EVENT_TYPES } from "../src/lib/audit";
import { AUDIT_UNRECORDED_GROUPS } from "../src/lib/audit-event-labels";

/**
 * Pins the current behaviour: approving OAuth consent writes no audit event.
 *
 * Follow-up, and a captain decision, not an implementation detail: recording the grant needs a
 * `consent.granted` event type carrying the client id and the requested scopes, plus a migration
 * widening the AuditEvent_event_type CHECK. This run's brief forbids both, so the gap is recorded
 * here instead of being faked with an event type that means something else.
 *
 * The assertions are static on purpose: the approval is a browser POST that better-auth's consent
 * endpoint answers with a redirect to the loopback callback, so no Weldall file ever sees the
 * decision to write a row for. When the event exists, replace these three cases with one that
 * observes the row.
 */

const APP_SRC = fileURLToPath(new URL("../src", import.meta.url));

// Every Weldall file an approval passes through: the button that POSTs accept=true, the page that
// renders it, the Next route that owns /api/auth/*, and the two server modules that inspect the
// consent request before better-auth handles it.
const CONSENT_PATH = [
  "app/consent/consent-options.tsx",
  "app/consent/consent-request.ts",
  "app/consent/page.tsx",
  "app/api/auth/[...all]/route.ts",
  "server/auth/consent.ts",
] as const;

const AUDIT_WRITE =
  /auditEvent\.create|writeAudit|prismaAuditWriter|audit\/service|AUDIT_EVENT_TYPES/;

describe("consent approval audit gap", () => {
  it("has no audit event type for a consent grant", () => {
    expect(AUDIT_EVENT_TYPES.filter((eventType) => /consent/i.test(eventType))).toEqual([]);
  });

  it("writes no audit event anywhere on the approval path", () => {
    const offenders = CONSENT_PATH.filter((file) =>
      AUDIT_WRITE.test(readFileSync(join(APP_SRC, file), "utf8")),
    );

    expect(offenders).toEqual([]);
  });

  it("says on the audit page that a consent grant is not recorded", () => {
    const unrecorded = AUDIT_UNRECORDED_GROUPS.join(" ");

    expect(unrecorded).toMatch(/Consent grants: a user approving a client's scopes writes no/);
  });
});
