/**
 * The words and states a status row reports. Server-safe on purpose: it carries no client directive
 * and no imports, so a server component may call it. Calling a plain function that lives in a
 * client module throws React #441 at request time and hands the reader an error boundary.
 */

/** Every state a configuration row reports. A disabled or test row cannot exist without its reason. */
export type StatusInput =
  { state: "enabled" } | { state: "disabled"; reason: string } | { state: "test"; reason: string };

/** The glyph that carries the state when colour does not reach the reader. */
export type StatusShape = "check" | "off" | "flask";

export interface StatusDescriptor {
  state: StatusInput["state"];
  label: string;
  shape: StatusShape;
  /** Null only for an enabled row. */
  reason: string | null;
}

const labels = { enabled: "Enabled", disabled: "Disabled", test: "Test" } as const;
const shapes: Record<StatusInput["state"], StatusShape> = {
  enabled: "check",
  disabled: "off",
  test: "flask",
};

/** One source for the words a row shows and the legend that explains it. */
export function statusBadge(status: StatusInput): StatusDescriptor {
  return {
    state: status.state,
    label: labels[status.state],
    shape: shapes[status.state],
    reason: status.state === "enabled" ? null : status.reason,
  };
}

/** The fields a login provider needs to say whether it is production or fixture data. */
export interface LoginProviderStatusInput {
  enabled: boolean;
  hasClientSecret: boolean;
  issuer: string;
  allowedEmailDomains: readonly string[];
}

/** The reserved documentation domain the fixture seed signs in, and the local deployment's issuer TLD. */
const FIXTURE_EMAIL_DOMAIN = "example.com";
const FIXTURE_ISSUER_SUFFIX = ".localdev";
const fixtureNote = " A development fixture, not a production identity provider.";

function issuerHost(issuer: string) {
  try {
    return new URL(issuer).hostname;
  } catch {
    return "";
  }
}

export function isDevelopmentFixture(provider: LoginProviderStatusInput) {
  return (
    issuerHost(provider.issuer).endsWith(FIXTURE_ISSUER_SUFFIX) ||
    provider.allowedEmailDomains.includes(FIXTURE_EMAIL_DOMAIN)
  );
}

/** Off wins over test: switching a fixture on is the action, so the row has to read as off first. */
export function loginProviderStatus(provider: LoginProviderStatusInput): StatusInput {
  const note = isDevelopmentFixture(provider) ? fixtureNote : "";
  if (!provider.enabled)
    return {
      state: "disabled",
      reason: `${
        provider.hasClientSecret
          ? "Switched off by an administrator."
          : "No client secret is stored."
      }${note}`,
    };
  if (isDevelopmentFixture(provider))
    return {
      state: "test",
      reason:
        "Signs in the reserved development accounts only; it cannot serve production sign-in.",
    };
  return { state: "enabled" };
}
