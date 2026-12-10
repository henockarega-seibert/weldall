/**
 * One marker for fixture data, shared by every surface that reads it. Server-safe on purpose: the
 * module carries no client directive, so the admin overview may render it and a client table may
 * import the same predicate.
 */
import { Badge } from "@astryxdesign/core/Badge";

/** Reserved documentation domain: the login fixture seeds its accounts under it, so a row under it is test data. */
const FIXTURE_EMAIL_DOMAIN = "example.com";

/** The marker's words, stated once: the badge prints them and an accessible name reuses them. */
export const FIXTURE_LABEL = "Test data";

/**
 * What the marker means, stated once. Every surface that prints the badge names the same object, so
 * a reader who meets it in four tables reads one definition rather than four guesses.
 */
export const FIXTURE_DEFINITION =
  "Test data is sample data the development seed script creates. It is safe to delete, and it is never in production.";

/** The same words inside a sentence, where the row's state was already named. */
export const FIXTURE_REASON = FIXTURE_LABEL.toLowerCase();

/** True for an address the development fixture owns, so a surface can mark the row it reads. */
export function isFixtureEmail(email: string | null | undefined): boolean {
  return (
    typeof email === "string" && email.trim().toLowerCase().endsWith(`@${FIXTURE_EMAIL_DOMAIN}`)
  );
}

/**
 * Adds the marker beside a row's own data; it never replaces what the row shows. The marker carries
 * the one legend in its title and in its accessible description, so every page that prints the
 * badge reaches the definition from the row itself instead of needing a second copy of the words.
 */
export function FixtureBadge() {
  return (
    <span
      className="inline-flex"
      data-fixture="true"
      aria-description={FIXTURE_DEFINITION}
      title={FIXTURE_DEFINITION}
    >
      {/* One label in one style: a badge plus a fragment read as two columns, not as a marker. */}
      <Badge label={FIXTURE_LABEL} variant="neutral" />
    </span>
  );
}
