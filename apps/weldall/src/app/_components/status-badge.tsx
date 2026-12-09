"use client";

import { StatusBadge as SharedStatusBadge, type DisabledCause } from "../admin/status-badge";
import type { StatusInput } from "./status-badge-state";

/**
 * The connectors surfaces name the cause in a sentence; the shared badge names it in a cause.
 * shortcut: those surfaces print only these two sentences, upgrade if a third cause appears.
 */
const disabledCauses: Record<string, DisabledCause> = {
  "No client secret is stored.": "missing-secret",
  "Switched off by an administrator.": "switched-off",
};

/**
 * The one badge component, so every surface that shows a state shows the same glyph and words.
 * This module only keeps the older sentence-shaped input working for the connectors pages.
 */
export function StatusBadge(status: StatusInput) {
  if (status.state === "enabled") return <SharedStatusBadge state="enabled" />;
  if (status.state === "test") return <SharedStatusBadge state="test" />;
  return (
    <SharedStatusBadge cause={disabledCauses[status.reason] ?? "switched-off"} state="disabled" />
  );
}
