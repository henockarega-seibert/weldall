import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatTimestamp } from "../src/app/_components/format-timestamp";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

// The rows come from the list query and the filters from the URL, so those two are the only inputs
// replaced here: every assertion below is on the markup the component writes.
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

import { AuditEventsTable, auditDetailJson } from "../src/app/admin/audit/audit-events-table";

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

const storedSkillId = "cmxg2rcdd0005n401i10csvyk";
const occurredAt = "2026-12-12T09:14:00.000Z";
/** The arrow the change record prints, spelled once so the assertions read it as one character. */
const arrow = "\u2192";
const ellipsis = "\u2026";

function auditEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: "audit-1",
    schemaVersion: 1,
    eventType: "skill.created",
    occurredAt,
    actorType: "user",
    actorId: "user-1",
    actorEmail: "alice@example.com",
    clientId: null,
    requestId: "request-1",
    correlationId: null,
    outcome: "success",
    reasonCode: null,
    subjectType: "skill",
    subjectId: storedSkillId,
    metadata: { slug: "expense-helper" },
    subjectLabel: "expense-helper",
    ...overrides,
  };
}

/** A seeded machine token row: the seed writes no actor email for these. */
function seededMachineRow(overrides: Record<string, unknown> = {}) {
  return auditEvent({
    id: "audit-machine",
    eventType: "machine_token.issued",
    actorType: "machine",
    actorId: "dev-expenses-reader",
    actorEmail: null,
    clientId: "dev-expenses-reader",
    subjectType: "machine_access_token",
    subjectId: "dev-usage-dev-expenses-reader-0",
    subjectLabel: "dev-expenses-reader",
    metadata: {
      clientId: "dev-expenses-reader",
      kid: "dev-m2m-e2e",
      audience: "https://expenses.seibert.localdev/api",
      requestedScopes: ["expenses:read"],
      grantedScopes: ["expenses:read"],
      jti: "dev-usage-dev-expenses-reader-0",
      issuedAt: occurredAt,
      expiresAt: "2026-12-12T09:19:00.000Z",
    },
    ...overrides,
  });
}

/** Renders the table with the rows and the total the list query would return. */
function renderTable(items: Array<Record<string, unknown>>, total = items.length) {
  mocks.useQuery.mockReturnValue({ data: { items, total }, error: null, isPending: false });
  return renderToStaticMarkup(<AuditEventsTable />);
}

function visibleText(html: string) {
  return [...html.matchAll(/>([^<>]+)</g)]
    .map((match) => match[1])
    .join(" ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** One data row's markup, in row order, with the header row left out. */
function rowHtml(html: string, index: number) {
  const rows = html.split("</tr>").slice(0, -1);
  return rows.slice(1)[index] ?? "";
}

beforeEach(() => {
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
});

describe("audit change row", () => {
  it("prints the value that changed beside the value it replaced", () => {
    const html = renderTable([
      auditEvent({
        eventType: "cli_settings.updated",
        subjectType: "cli_settings",
        subjectId: "default",
        subjectLabel: "CLI",
        metadata: {
          before: {
            appendixSha256: "a".repeat(64),
            logoUrl: "",
            darkLogoUrl: "",
            version: 2,
          },
          after: {
            appendixSha256: "b".repeat(64),
            logoUrl: "https://weldall.example.com/logo.svg",
            darkLogoUrl: "",
            version: 3,
          },
        },
      }),
    ]);
    const row = visibleText(rowHtml(html, 0));

    // The row names the change it records, not only the object and the outcome.
    expect(row).toContain(`logoUrl: none ${arrow} https://weldall.example.com/logo.svg`);
    expect(row).toContain(`appendixSha256: aaaaaaaa${ellipsis} ${arrow} bbbbbbbb${ellipsis}`);
    // The version counter is bookkeeping, not the change.
    expect(row).not.toContain("version:");
  });

  it("prints a replaced list for a row whose change is a list", () => {
    const html = renderTable([
      auditEvent({
        eventType: "user_scopes.replaced",
        subjectType: "email_scope_assignment",
        subjectId: "assignment-1",
        subjectLabel: "alice@example.com",
        metadata: {
          normalizedEmail: "alice@example.com",
          beforeScopes: ["expenses:read"],
          afterScopes: ["expenses:read", "reports:read"],
          addedScopes: ["reports:read"],
          removedScopes: [],
          source: "admin_api",
          versionBefore: 1,
          versionAfter: 2,
        },
      }),
    ]);
    const row = visibleText(rowHtml(html, 0));

    expect(row).toContain(`scopes: expenses:read ${arrow} expenses:read, reports:read`);
    expect(row).not.toContain("version:");
  });

  it("says nothing about a change for a row whose metadata records none", () => {
    const row = visibleText(rowHtml(renderTable([auditEvent()]), 0));

    expect(row).not.toContain(arrow);
    expect(row).not.toContain("Change:");
  });
});

describe("audit row timestamps", () => {
  it("prints every instant on the page in the one format and the one zone", () => {
    const html = renderTable([seededMachineRow()]);
    const times = [...html.matchAll(/<time[^>]*datetime="([^"]+)"[^>]*>([^<]*)<\/time>/gi)];

    expect(times).toHaveLength(1);
    expect(times[0][1]).toBe(occurredAt);
    expect(times[0][2]).toBe(formatTimestamp(occurredAt));
    // The zone is named, so one instant cannot read as two moments on two pages.
    expect(times[0][2]).toContain("UTC");
    // No stored instant leaks into the text a reader sees beside the formatted one.
    expect(visibleText(html)).not.toContain(occurredAt);
  });

  it("formats the instants the detail panel would print", () => {
    const detail = auditDetailJson(seededMachineRow());

    expect(detail).toContain(formatTimestamp(occurredAt));
    expect(detail).toContain(formatTimestamp("2026-12-12T09:19:00.000Z"));
    expect(detail).toContain("UTC");
    expect(detail).not.toContain(occurredAt);
    expect(detail).not.toContain("2026-12-12T09:19:00.000Z");
  });
});

describe("audit actor type", () => {
  it("marks the actor's type on the row", () => {
    const html = renderTable([auditEvent({ id: "audit-1" }), seededMachineRow()]);
    const person = visibleText(rowHtml(html, 0));
    const machine = visibleText(rowHtml(html, 1));

    expect(person).toContain("User");
    expect(person).not.toContain("Machine client");
    expect(machine).toContain("Machine client");
    // The type is a cell of its own, so the row's name keeps the five fields it always named.
    expect(html).not.toContain("Actor type:");
  });
});

describe("audit fixture mark", () => {
  it("marks the seeded machine clients the address rule cannot see", () => {
    const html = renderTable([
      seededMachineRow(),
      seededMachineRow({
        id: "audit-other-machine",
        actorId: "prod-reader",
        clientId: "prod-reader",
        subjectId: "prod-usage-0",
        subjectLabel: "prod-reader",
        metadata: { clientId: "prod-reader" },
      }),
    ]);

    expect(rowHtml(html, 0)).toContain('data-fixture="true"');
    expect(rowHtml(html, 1)).not.toContain('data-fixture="true"');
    // The legend states what the mark means once, for the rows that repeat it.
    expect(visibleText(html)).toContain("Rows carrying this marker are fixture accounts");
  });

  it("prints no legend when no machine row is seeded", () => {
    const html = renderTable([
      seededMachineRow({
        id: "audit-other-machine",
        actorId: "prod-reader",
        clientId: "prod-reader",
      }),
    ]);

    expect(html).not.toContain('aria-label="Audit row marker legend"');
  });
});
