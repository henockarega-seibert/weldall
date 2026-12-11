import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

// The rows come from the list query and the filters from the URL, so those two are the only
// inputs replaced here: every assertion below is on the markup the component writes.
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

import { AuditEventsTable } from "../src/app/admin/audit/audit-events-table";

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

function auditEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: "audit-1",
    schemaVersion: 1,
    eventType: "skill.created",
    occurredAt: "2026-12-12T09:14:00.000Z",
    actorType: "user",
    actorId: "user-1",
    actorEmail: "alice@example.com",
    clientId: null,
    requestId: "request-1",
    correlationId: null,
    outcome: "success",
    reasonCode: null,
    subjectType: "skill",
    subjectId: "cmxg2rcdd0005n401i10csvyk",
    metadata: { slug: "expense-helper" },
    subjectLabel: "expense-helper",
    ...overrides,
  };
}

/** Renders the table with the rows and the total the list query would return. */
function renderTable(items: Array<Record<string, unknown>>, total = items.length) {
  mocks.useQuery.mockReturnValue({ data: { items, total }, error: null, isPending: false });
  return renderToStaticMarkup(<AuditEventsTable />);
}

/** Every pagination landmark, with the offset it sits at in the markup. */
function pagers(html: string) {
  return [...html.matchAll(/<nav[^>]*aria-label="([^"]*)"/g)].map((match) => ({
    label: match[1],
    at: match.index,
  }));
}

/** The offset of the first data row. The header row carries no row index. */
function firstRowAt(html: string) {
  return html.indexOf('aria-rowindex="2"');
}

beforeEach(() => {
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
});

describe("audit pager position", () => {
  it("renders the pager above the first row as well as below the last one", () => {
    const html = renderTable([auditEvent({ id: "audit-1" })], 490);
    const [top, bottom] = pagers(html);

    expect(pagers(html)).toHaveLength(2);
    // The count and the page controls are reachable before a reader meets 200 rows.
    expect(top.at).toBeLessThan(firstRowAt(html));
    expect(bottom.at).toBeGreaterThan(html.lastIndexOf("</tr>"));
    // Two landmarks of the same name would be indistinguishable, so only the position differs.
    expect(top.label).toBe("Audit event pages above the rows");
    expect(bottom.label).toBe("Audit event pages");
  });

  it("prints the row range above the first row, not only below the last", () => {
    const html = renderTable([auditEvent({ id: "audit-1" })], 490);
    const range = html.indexOf("1\u2013200 of 490");

    expect(range).toBeGreaterThan(-1);
    expect(range).toBeLessThan(firstRowAt(html));
  });

  it("renders no pager at all when the whole log fits on one page", () => {
    const html = renderTable([auditEvent({ id: "audit-1" }), auditEvent({ id: "audit-2" })]);

    expect(pagers(html)).toHaveLength(0);
  });
});

describe("audit row expander name", () => {
  it("names the expander by its action and leaves the subject to the row header", () => {
    const html = renderTable([auditEvent({ id: "audit-1" }), auditEvent({ id: "audit-2" })]);
    const names = [...html.matchAll(/aria-label="(Show details for [^"]*)"/g)].map(
      (match) => match[1],
    );
    const rowHeader = [...html.matchAll(/<th[^>]*scope="row"[^>]*>/g)].map((match) => match[0]);

    expect(names).toEqual(["Show details for this event", "Show details for this event"]);
    expect(rowHeader).toHaveLength(2);
    // The subject is not lost, it moved to the cell that already names it on screen.
    for (const header of rowHeader) expect(header).toContain('aria-label="expense-helper"');
    // The row itself still carries its fields, so the two rows stay distinguishable.
    expect(html).toContain("Subject: expense-helper");
    expect(html).toContain("Type: Skill added (skill.created)");
  });
});
