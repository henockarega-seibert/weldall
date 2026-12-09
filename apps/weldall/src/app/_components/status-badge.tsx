"use client";

import { Badge, type BadgeVariant } from "@astryxdesign/core/Badge";
import { Text } from "@astryxdesign/core/Text";
import { statusBadge, type StatusInput, type StatusShape } from "./status-badge-state";

const variants: Record<StatusInput["state"], BadgeVariant> = {
  enabled: "success",
  disabled: "neutral",
  test: "purple",
};

export function StatusBadge(status: StatusInput) {
  const { state, label, shape, reason } = statusBadge(status);
  return (
    <span
      className="inline-flex flex-wrap items-center gap-2"
      data-shape={shape}
      data-status={state}
    >
      <Badge icon={<ShapeIcon shape={shape} />} label={label} variant={variants[state]} />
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
