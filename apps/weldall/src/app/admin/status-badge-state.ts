/**
 * The words a status row prints, and the shapes that repeat them without colour. Server-safe on
 * purpose: it carries no client directive and imports only a type, which TypeScript erases, so a
 * server component may call statusBadge() without pulling in the client badge and React #441.
 */
import type { BadgeVariant } from "@astryxdesign/core/Badge";

/**
 * Why a row is off. Each cause gets its own word, so a reader never has to work out which kind of
 * "off" a row means: `Disabled` is only ever a row an administrator switched off.
 */
export type DisabledCause =
  "missing-secret" | "missing-permission" | "switched-off" | "discovery-off";

/**
 * Every state a configuration row reports. `label` renames the state in the surface's own words
 * (the public directory says "Available"), and is the only thing a surface may override.
 */
export type StatusInput = (
  | { state: "enabled" }
  | { state: "disabled"; cause: DisabledCause }
  | { state: "missing" }
  | { state: "configured" }
  | { state: "test" }
) & { label?: string };

/** The glyph that carries the state when colour does not reach the reader. */
export type StatusShape = "check" | "off" | "lock" | "alert" | "flask";

export interface StatusDescriptor {
  state: StatusInput["state"];
  cause: DisabledCause | null;
  label: string;
  shape: StatusShape;
  tone: BadgeVariant;
  /** The cause in words. Null when the label already says it, or when the row has nothing to explain. */
  reason: string | null;
}

interface Copy {
  label: string;
  shape: StatusShape;
  tone: BadgeVariant;
  reason: string | null;
}

/**
 * Four ways a row is off, four words. `switched-off` is the only cause that prints "Disabled";
 * a row short of a secret says "Not configured", which names the state without restating the
 * credential column's own "Missing". A discovery column says "Off", never "Disabled".
 */
const disabledCopy: Record<DisabledCause, Copy> = {
  "switched-off": {
    label: "Disabled",
    shape: "off",
    tone: "neutral",
    reason: "Switched off by an administrator.",
  },
  "missing-secret": {
    label: "Not configured",
    shape: "off",
    tone: "warning",
    // The credential column already states that no secret is stored, so the status does not repeat it.
    reason: null,
  },
  "missing-permission": {
    label: "Locked",
    shape: "lock",
    tone: "neutral",
    reason:
      "You do not hold the scopes this resource requires. Ask an administrator to grant them.",
  },
  "discovery-off": {
    label: "Off",
    shape: "off",
    tone: "neutral",
    reason: "Discovery is switched off for this resource.",
  },
};

/**
 * The test state prints the fixture marker's own words, so a reader meets one marker ("Test data")
 * in every table rather than one word in a status column and another beside the row's name. The
 * marker carries the one definition, so no separate reason repeats it.
 */
const stateCopy: Record<Exclude<StatusInput["state"], "disabled">, Copy> = {
  enabled: { label: "Enabled", shape: "check", tone: "success", reason: null },
  missing: { label: "Missing", shape: "alert", tone: "warning", reason: null },
  configured: { label: "Configured", shape: "check", tone: "success", reason: null },
  test: { label: "Test data", shape: "flask", tone: "purple", reason: null },
};

/** One source for the words a row shows and the shape that repeats them without colour. */
export function statusBadge(status: StatusInput): StatusDescriptor {
  if (status.state === "disabled") {
    const copy = disabledCopy[status.cause];
    return {
      state: status.state,
      cause: status.cause,
      label: status.label ?? copy.label,
      shape: copy.shape,
      tone: copy.tone,
      reason: copy.reason,
    };
  }
  const copy = stateCopy[status.state];
  return {
    state: status.state,
    cause: null,
    label: status.label ?? copy.label,
    shape: copy.shape,
    tone: copy.tone,
    reason: copy.reason,
  };
}
