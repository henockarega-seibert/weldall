/**
 * One status vocabulary for every table that prints a state. Server-safe on purpose: the module
 * carries no client directive, so a server component may call statusBadge() and render the badge
 * without React #441 at request time.
 */
import { Badge, type BadgeVariant } from "@astryxdesign/core/Badge";
import { Text } from "@astryxdesign/core/Text";

/** Why a row is off. One sentence each, so the cause is on the surface the reader is on. */
export type DisabledCause =
  | "missing-secret"
  | "missing-permission"
  | "switched-off"
  | "discovery-off";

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
  /** The cause in words. Null only for a state that has nothing to explain. */
  reason: string | null;
}

interface Copy {
  label: string;
  shape: StatusShape;
  tone: BadgeVariant;
  reason: string | null;
}

/** Four ways a row is off, four sentences. A discovery column says "Off", never "Disabled". */
const disabledCopy: Record<DisabledCause, Copy> = {
  "switched-off": {
    label: "Disabled",
    shape: "off",
    tone: "neutral",
    reason: "Switched off by an administrator.",
  },
  "missing-secret": {
    label: "Disabled",
    shape: "off",
    tone: "warning",
    reason: "No client secret is stored.",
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

const stateCopy: Record<Exclude<StatusInput["state"], "disabled">, Copy> = {
  enabled: { label: "Enabled", shape: "check", tone: "success", reason: null },
  missing: { label: "Missing", shape: "alert", tone: "warning", reason: null },
  configured: { label: "Configured", shape: "check", tone: "success", reason: null },
  test: { label: "Test", shape: "flask", tone: "purple", reason: "Development fixture." },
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

export function StatusBadge(status: StatusInput) {
  const { state, cause, label, shape, tone, reason } = statusBadge(status);
  return (
    <span
      className="inline-flex flex-wrap items-center gap-2"
      data-cause={cause ?? undefined}
      data-shape={shape}
      data-status={state}
    >
      <Badge icon={<ShapeIcon shape={shape} />} label={label} variant={tone} />
      {reason ? (
        <Text color="secondary" type="supporting">
          {reason}
        </Text>
      ) : null}
    </span>
  );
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
  if (shape === "flask")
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
  if (shape === "lock")
    return (
      <svg {...frame}>
        <rect
          height="6.5"
          rx="1.2"
          stroke="currentColor"
          strokeWidth="1.5"
          width="9"
          x="3.5"
          y="7"
        />
        <path d="M5.75 7V5.25a2.25 2.25 0 0 1 4.5 0V7" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    );
  return (
    <svg {...frame}>
      <path
        d="M8 2.5 14 13H2L8 2.5Z"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
      <path d="M8 6.6v3" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
      <circle cx="8" cy="11.3" fill="currentColor" r="0.75" />
    </svg>
  );
}
