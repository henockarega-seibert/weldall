"use client";

import { Badge, type BadgeVariant } from "@astryxdesign/core/Badge";
import { Text } from "@astryxdesign/core/Text";

/** Every state a configuration row reports. A disabled or test row cannot exist without its reason. */
export type StatusInput =
  { state: "enabled" } | { state: "disabled"; reason: string } | { state: "test"; reason: string };

/** The glyph that carries the state when colour does not reach the reader. */
export type StatusShape = "check" | "off" | "flask";

export interface StatusDescriptor {
  state: StatusInput["state"];
  label: string;
  variant: BadgeVariant;
  shape: StatusShape;
  /** Null only for an enabled row. */
  reason: string | null;
}

const labels = { enabled: "Enabled", disabled: "Disabled", test: "Test" } as const;
const variants: Record<StatusInput["state"], BadgeVariant> = {
  enabled: "success",
  disabled: "neutral",
  test: "purple",
};
const shapes: Record<StatusInput["state"], StatusShape> = {
  enabled: "check",
  disabled: "off",
  test: "flask",
};

/** One source for the badge a row shows and the legend that explains it. */
export function statusBadge(status: StatusInput): StatusDescriptor {
  return {
    state: status.state,
    label: labels[status.state],
    variant: variants[status.state],
    shape: shapes[status.state],
    reason: status.state === "enabled" ? null : status.reason,
  };
}

export function StatusBadge(status: StatusInput) {
  const { state, label, variant, shape, reason } = statusBadge(status);
  return (
    <span
      className="inline-flex flex-wrap items-center gap-2"
      data-shape={shape}
      data-status={state}
    >
      <Badge icon={<ShapeIcon shape={shape} />} label={label} variant={variant} />
      {reason ? (
        <Text color="secondary" type="supporting">
          {reason}
        </Text>
      ) : null}
    </span>
  );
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

function ShapeIcon({ shape }: { shape: StatusShape }) {
  const frame = {
    "aria-hidden": "true",
    fill: "none",
    height: 12,
    viewBox: "0 0 16 16",
    width: 12,
    xmlns: "http://www.w3.org/2000/svg",
  } as const;
  if (shape === "check")
    return (
      <svg {...frame}>
        <path
          d="M3 8.5 6.5 12 13 4.5"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    );
  if (shape === "off")
    return (
      <svg {...frame}>
        <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="2" />
        <path d="M4.1 11.9 11.9 4.1" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  return (
    <svg {...frame}>
      <path
        d="M6.5 2h3v3.2l3 6.1a1.6 1.6 0 0 1-1.4 2.3H4.9a1.6 1.6 0 0 1-1.4-2.3l3-6.1V2Z"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
    </svg>
  );
}
