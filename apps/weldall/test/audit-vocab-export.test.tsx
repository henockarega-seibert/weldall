import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUDIT_EVENT_TYPES, type AuditEventDto } from "../src/lib/audit";
import { AUDIT_EVENT_COPY, auditEventCopy } from "../src/lib/audit-event-labels";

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
import {
  AUDIT_EVENT_TYPES as SERVICE_EVENT_TYPES,
  AUDIT_EXPORT_EVENT_TYPE,
  parseAuditExportQuery,
} from "../src/server/audit/service";

const exportEvent: AuditEventDto = {
  id: "audit-export-1",
  schemaVersion: 1,
  eventType: "audit.exported",
  occurredAt: "2026-12-12T09:14:00.000Z",
  actorType: "user",
  actorId: "user-1",
  actorEmail: "alice@example.com",
  clientId: null,
  requestId: "request-export-1",
  correlationId: null,
  outcome: "success",
  reasonCode: null,
  subjectType: null,
  subjectId: null,
  metadata: { filters: { sort: "occurredAt.desc" }, rowCount: 2 },
};

const noQueryState = {
  from: "",
  to: "",
  eventType: "",
  outcome: "",
  actorEmail: "",
  subject: "",
  page: 1,
  sort: [{ id: "occurredAt", desc: true }],
};

beforeEach(() => {
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
  mocks.useQuery.mockReturnValue({
    data: { items: [exportEvent], total: 1 },
    error: null,
    isPending: false,
  });
});

describe("export event vocabulary", () => {
  it("lists the export event beside its siblings", () => {
    expect(AUDIT_EVENT_TYPES.filter((type) => type === "audit.exported")).toHaveLength(1);
    expect(AUDIT_EVENT_TYPES).toContain(AUDIT_EXPORT_EVENT_TYPE);
  });

  it("labels and describes the export event like every other type", () => {
    const copy = AUDIT_EVENT_COPY["audit.exported"];

    expect(copy.label.trim()).not.toBe("");
    expect(copy.description.trim()).not.toBe("");
    // A label that still reads as a machine code is not a label.
    expect(copy.label).not.toBe("audit.exported");
    expect(copy.label).not.toMatch(/[._]/);
    expect(copy.description).not.toContain("\n");
    expect(copy.description).toMatch(/\.$/);
    expect(copy.description.split(" ").length).toBeGreaterThan(5);
  });

  it("serves the vocabulary the copy table describes, with no local addition", () => {
    // The service used to add this type itself. One list means the filter, the count and the
    // copy table cannot drift apart.
    expect([...SERVICE_EVENT_TYPES]).toEqual([...AUDIT_EVENT_TYPES]);
  });

  it("accepts the export type as an export filter and still refuses an unknown type", () => {
    expect(parseAuditExportQuery(new URLSearchParams("eventType=audit.exported"))?.eventType).toBe(
      "audit.exported",
    );
    expect(
      parseAuditExportQuery(new URLSearchParams("eventType=audit.not_recorded")),
    ).toBeNull();
  });
});

describe("export event on the audit page", () => {
  it("counts the export type in the sentence above the rows", () => {
    expect(AUDIT_EVENT_TYPES).toHaveLength(44);

    const html = renderToStaticMarkup(createElement(AuditPage));

    expect(html).toContain("44 event types are recorded.");
  });

  it("prints the export row as a sentence and keeps the raw code underneath", () => {
    const html = renderToStaticMarkup(createElement(AuditPage));
    const label = auditEventCopy("audit.exported").label;

    expect(html).toContain(label);
    expect(html).toContain("<code>audit.exported</code>");
    expect(label).not.toBe("audit.exported");
  });
});
