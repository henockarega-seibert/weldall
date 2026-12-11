import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUDIT_EVENT_TYPES, type AuditEventDto } from "../src/lib/audit";
import {
  AUDIT_EVENT_COPY,
  AUDIT_RECORDED_GROUPS,
  AUDIT_RETENTION_NOTE,
  AUDIT_UNRECORDED_GROUPS,
  auditEventCopy,
  auditEventRowName,
  auditResultCountText,
  formatAuditTimestamp,
} from "../src/lib/audit-event-labels";
import { formatTimestamp } from "../src/app/_components/format-timestamp";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.useQuery }));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({ admin: { auditEvents: { list: { queryOptions: () => ({}) } } } }),
}));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: () => ({}) }),
  parseAsInteger: { withDefault: () => ({}) },
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: mocks.useQueryStates,
}));

import AuditPage from "../src/app/admin/audit/page";

const event: AuditEventDto = {
  id: "audit-1",
  schemaVersion: 1,
  eventType: "id_jag.issued",
  occurredAt: "2026-12-12T09:14:00.000Z",
  actorType: "user",
  actorId: "user-1",
  actorEmail: "alice@example.com",
  clientId: "weldall-cli",
  requestId: "request-1",
  correlationId: null,
  outcome: "success",
  reasonCode: null,
  subjectType: "resource",
  subjectId: "https://expenses.example.com",
  metadata: {},
};

const noQueryState = {
  from: "",
  to: "",
  eventType: "",
  outcome: "",
  actorEmail: "",
  page: 1,
  sort: [{ id: "occurredAt", desc: true }],
};

beforeEach(() => {
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
  mocks.useQuery.mockReturnValue({
    data: { items: [event], total: 1 },
    error: null,
    isPending: false,
  });
});

describe("audit event copy", () => {
  it("labels and describes every recorded event type", () => {
    expect(Object.keys(AUDIT_EVENT_COPY).sort()).toEqual([...AUDIT_EVENT_TYPES].sort());

    for (const eventType of AUDIT_EVENT_TYPES) {
      const copy = AUDIT_EVENT_COPY[eventType];
      expect(copy.label.trim(), eventType).not.toBe("");
      expect(copy.description.trim(), eventType).not.toBe("");
      expect(copy.description, eventType).not.toContain("\n");
      // A label that still reads as a machine code is not a label.
      expect(copy.label, eventType).not.toBe(eventType);
      expect(copy.label, eventType).not.toMatch(/[._]/);
    }
  });

  it("keeps every label distinct so rows stay distinguishable", () => {
    const labels = AUDIT_EVENT_TYPES.map((eventType) => AUDIT_EVENT_COPY[eventType].label);
    expect(new Set(labels).size).toBe(AUDIT_EVENT_TYPES.length);
  });

  it("keeps the recorded event type list unchanged", () => {
    expect(AUDIT_EVENT_TYPES).toHaveLength(43);
  });

  it("falls back to the raw code for a type this version does not know", () => {
    expect(auditEventCopy("future.event").label).toBe("future.event");
    expect(auditEventCopy("future.event").description).not.toBe("");
  });
});

describe("audit event row name", () => {
  it("names the label, raw code, actor, formatted timestamp and outcome", () => {
    const name = auditEventRowName(event);

    expect(name).toContain("ID-JAG issued");
    expect(name).toContain("id_jag.issued");
    expect(name).toContain("alice@example.com");
    expect(name).toContain(formatAuditTimestamp(event.occurredAt));
    expect(name).toContain("success");
  });

  it("falls back to the actor id when the event carries no email", () => {
    expect(auditEventRowName({ ...event, actorEmail: null })).toContain("user-1");
  });
});

describe("audit result count", () => {
  it("counts events with no filter applied", () => {
    expect(auditResultCountText(476, false)).toBe("476 audit events in total.");
    expect(auditResultCountText(1, false)).toBe("1 audit event in total.");
  });

  it("says the count matches the active filters", () => {
    expect(auditResultCountText(3, true)).toBe("3 audit events match these filters.");
    expect(auditResultCountText(1, true)).toBe("1 audit event matches these filters.");
  });
});

describe("audit page", () => {
  it("announces the result count in a polite live region", () => {
    const html = renderToStaticMarkup(createElement(AuditPage));

    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("1 audit event in total.");
  });

  it("updates the announced count when a filter is set", () => {
    mocks.useQueryStates.mockReturnValue([
      { ...noQueryState, eventType: "id_jag.issued" },
      vi.fn(),
    ]);
    mocks.useQuery.mockReturnValue({
      data: { items: [event, { ...event, id: "audit-2" }, { ...event, id: "audit-3" }], total: 3 },
      error: null,
      isPending: false,
    });

    const html = renderToStaticMarkup(createElement(AuditPage));

    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("3 audit events match these filters.");
  });

  it("names each row by its fields and each expander by the action it opens", () => {
    const html = renderToStaticMarkup(createElement(AuditPage));
    const fields = [
      `Occurred: ${formatTimestamp(event.occurredAt)}`,
      "Type: ID-JAG issued (id_jag.issued)",
      "User / actor: alice@example.com",
      "Outcome: success",
      `Subject: ${event.subjectId}`,
    ].join("; ");

    expect(html).toContain(`aria-label="${fields}"`);
    expect(html).toContain('aria-label="Show details for this event"');
    // The row header names the object; the expander names only what it does.
    expect(html).toContain(`aria-label="${event.subjectId}"`);
  });

  it("keeps the raw event code as secondary text on the row", () => {
    const html = renderToStaticMarkup(createElement(AuditPage));

    expect(html).toContain("<code>id_jag.issued</code>");
    expect(html).toContain("ID-JAG issued");
  });

  it("states which event types are recorded and which are not", () => {
    const html = renderToStaticMarkup(createElement(AuditPage));

    for (const group of AUDIT_RECORDED_GROUPS) {
      // The CLI group carries the page's own name, asserted below.
      if (group.includes("CLI settings")) continue;
      expect(html).toContain(escapeHtml(group));
    }
    for (const group of AUDIT_UNRECORDED_GROUPS) expect(html).toContain(escapeHtml(group));
    expect(html).toContain("Not recorded here:");
    expect(html).toContain(AUDIT_RETENTION_NOTE);
  });

  it("names the CLI category as the navigation names that page", () => {
    const html = renderToStaticMarkup(createElement(AuditPage));

    expect(html).toContain("Skills, connectors, client policy and CLI<");
    expect(html).not.toContain("client policy and CLI settings");
  });

  it("names sign-in failures, user lifecycle and consent grants as unrecorded", () => {
    const unrecorded = AUDIT_UNRECORDED_GROUPS.join(" ");

    expect(unrecorded).toMatch(/sign-in failures/i);
    expect(unrecorded).toMatch(/user lifecycle/i);
    expect(unrecorded).toMatch(/consent grants/i);
  });

  it("claims no retention period beyond what the code does", () => {
    expect(AUDIT_RETENTION_NOTE).not.toMatch(
      /\b\d+\s*(day|days|week|weeks|month|months|year|years)\b/i,
    );
  });

  it("offers no export or download control", () => {
    const html = renderToStaticMarkup(createElement(AuditPage));
    const visibleText = [...html.matchAll(/>([^<>]+)</g)].map((match) => match[1]).join(" ");

    expect(visibleText).not.toMatch(/\b(export|download)\b/i);
  });
});

// React escapes these five characters in text nodes and attribute values.
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}
