/**
 * One marker for fixture data, shared by every surface that reads it. Server-safe on purpose: the
 * module carries no client directive, so the admin overview may render it and a client table may
 * import the same predicate.
 */
import { Badge } from "@astryxdesign/core/Badge";
import { Text } from "@astryxdesign/core/Text";

/** Reserved documentation domain: the login fixture seeds its accounts under it, so a row under it is test data. */
const FIXTURE_EMAIL_DOMAIN = "example.com";

/** The words the marker states. A surface that names a row in its own words reuses the same phrase. */
export const FIXTURE_REASON = "test data";

/** True for an address the development fixture owns, so a surface can mark the row it reads. */
export function isFixtureEmail(email: string | null | undefined): boolean {
  return (
    typeof email === "string" && email.trim().toLowerCase().endsWith(`@${FIXTURE_EMAIL_DOMAIN}`)
  );
}

/** Adds the marker beside a row's own data; it never replaces what the row shows. */
export function FixtureBadge() {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-1" data-fixture="true">
      {/* The badge carries the state word and the text completes it, so the marker reads "Test data". */}
      <Badge label="Test" variant="neutral" />
      <Text color="secondary" type="supporting">
        data
      </Text>
    </span>
  );
}
