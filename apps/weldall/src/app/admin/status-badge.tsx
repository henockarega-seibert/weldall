/**
 * The one badge component. The words live in status-badge-state.ts, so a server component can
 * read a state without importing this module and the client badge it renders.
 */
import { Badge } from "@astryxdesign/core/Badge";
import { Text } from "@astryxdesign/core/Text";
import { FIXTURE_DEFINITION } from "./fixture-badge";
import { statusBadge, type StatusInput, type StatusShape } from "./status-badge-state";

export {
  statusBadge,
  type DisabledCause,
  type StatusDescriptor,
  type StatusInput,
  type StatusShape,
} from "./status-badge-state";

export function StatusBadge(status: StatusInput) {
  const { state, cause, label, shape, tone, reason } = statusBadge(status);
  return (
    <span
      className="inline-flex flex-wrap items-center gap-2"
      data-cause={cause ?? undefined}
      data-shape={shape}
      data-status={state}
      // The marker carries its own definition, so the legend is on the row that prints it.
      aria-description={state === "test" ? FIXTURE_DEFINITION : undefined}
      title={state === "test" ? FIXTURE_DEFINITION : undefined}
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
