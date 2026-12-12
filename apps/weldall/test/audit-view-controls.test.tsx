import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

type AuditQueryInput = {
  outcome?: string;
  pageSize?: number;
  page?: number;
  from?: string;
  to?: string;
  eventType?: string;
  email?: string;
  userId?: string;
  subject?: string;
  sort?: string;
};
type QueryResult = {
  data?: { items: unknown[]; total: number };
  error: null;
  isPending: boolean;
};

// The list query is the only data source and the URL is the only filter state, so those two are
// replaced here. The query options echo their input, so a count call is told apart from the page.
vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.useQuery }));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: { auditEvents: { list: { queryOptions: (input: AuditQueryInput) => ({ input }) } } },
  }),
}));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: () => ({}) }),
  parseAsInteger: { withDefault: () => ({}) },
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: mocks.useQueryStates,
}));

import {
  AuditEventsTable,
  auditOutcomeOptions,
  auditPeriodPresets,
} from "../src/app/admin/audit/audit-events-table";

const noQueryState = {
  from: "",
  to: "",
  eventType: "",
  outcome: "",
  actorEmail: "",
  subject: "",
  routine: "",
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

/** A row the default view is meant to keep out of sight. */
function routineRow(overrides: Record<string, unknown> = {}) {
  return auditEvent({
    id: "audit-routine",
    eventType: "id_jag.issued",
    subjectType: "id_jag",
    subjectId: "https://expenses.example.com",
    subjectLabel: "https://expenses.example.com",
    ...overrides,
  });
}

/**
 * Renders the table with the rows and total the list query returns, and the totals the three
 * outcome count queries return. A count with no entry stays pending, as it would on a slow call.
 */
function renderTable(
  items: Array<Record<string, unknown>>,
  total = items.length,
  counts: Record<string, number> = {},
) {
  mocks.useQuery.mockImplementation((query: { input: AuditQueryInput }): QueryResult => {
    const input = query.input ?? {};
    if (input.pageSize === 1) {
      const count = input.outcome ? counts[input.outcome] : undefined;
      return count === undefined
        ? { error: null, isPending: true }
        : { data: { items: [], total: count }, error: null, isPending: false };
    }
    return { data: { items, total }, error: null, isPending: false };
  });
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

/** One chunk per row, header first, so a row's own attributes are separable from its cells. */
function rows(html: string) {
  return html.split("</tr>").slice(0, -1);
}

function openTag(row: string) {
  return row.match(/<tr\b[^>]*>/)?.[0] ?? "";
}

/** The row is out of the view and the accessibility tree, not merely styled away. */
function isHidden(row: string) {
  return / hidden(?:=""|>|\s)/u.test(openTag(row));
}

beforeEach(() => {
  mocks.useQuery.mockReset();
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
});

describe("audit view switch", () => {
  it("hides both routine token types by default and says how many it hides", () => {
    const html = renderTable(
      [
        routineRow(),
        routineRow({
          id: "audit-routine-2",
          eventType: "machine_token.issued",
          subjectType: "machine_token",
          subjectId: "dev-invoice-sync",
          subjectLabel: "dev-invoice-sync",
        }),
        auditEvent(),
      ],
      3,
    );
    const [, first, second, third] = rows(html);

    expect(isHidden(first ?? "")).toBe(true);
    expect(isHidden(second ?? "")).toBe(true);
    expect(isHidden(third ?? "")).toBe(false);
    expect(visibleText(html)).toContain("Show 2 routine token rows");
  });

  it("keeps each hidden row's place in the log, so the row count does not move", () => {
    const html = renderTable([routineRow(), auditEvent()], 490);
    const [, first, second] = rows(html);

    // One page holds two rows of 490, and the header row is a row too.
    expect(html).toContain('aria-rowcount="491"');
    expect(openTag(first ?? "")).toContain('aria-rowindex="2"');
    expect(openTag(second ?? "")).toContain('aria-rowindex="3"');
  });

  it("shows the routine rows again when the switch is on", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noQueryState, routine: "all" }, vi.fn()]);

    const html = renderTable([routineRow(), auditEvent()], 2);
    const [, first] = rows(html);

    expect(isHidden(first ?? "")).toBe(false);
    expect(visibleText(html)).toContain("Hide 1 routine token row");
  });

  it("offers no switch on a page with no routine row to hide", () => {
    const html = renderTable([auditEvent()]);

    expect(visibleText(html)).not.toContain("routine token");
  });

  it("reports its pressed state and names the two event types it hides", () => {
    const off = renderTable([routineRow(), auditEvent()], 2);
    mocks.useQueryStates.mockReturnValue([{ ...noQueryState, routine: "all" }, vi.fn()]);
    const on = renderTable([routineRow(), auditEvent()], 2);

    expect(off).toContain('aria-pressed="false"');
    expect(visibleText(off)).toContain("Show 1 routine token row");
    expect(on).toContain('aria-pressed="true"');
    expect(visibleText(on)).toContain("Hide 1 routine token row");
    // The page holds one id_jag row, so the CLI token's code can only come from the definition.
    expect(visibleText(off)).toContain(
      "Routine token rows are id_jag.issued, one per desktop client grant, and machine_token.issued, one per CLI token.",
    );
  });

  it("names the hidden rows and offers the switch when every match is routine", () => {
    mocks.useQueryStates.mockReturnValue([
      { ...noQueryState, subject: "dev-report-builder" },
      vi.fn(),
    ]);

    const html = renderTable([
      routineRow({ subjectLabel: "dev-report-builder" }),
      routineRow({
        id: "audit-routine-2",
        eventType: "machine_token.issued",
        subjectLabel: "dev-report-builder",
      }),
    ]);
    const text = visibleText(html);

    expect(text).toContain("All 2 rows on this page are routine token rows, hidden by this view.");
    expect(text).toContain("Show 2 routine token rows");
    // A page whose every row is hidden is not a page with no matches.
    expect(text).not.toContain("No audit events match these filters.");
    expect(text).toContain("2 events in the log match \u201cdev-report-builder\u201d.");
    expect(text).not.toContain("The saved file holds the same rows.");
  });

  it("drops the hidden-rows state once the switch shows them", () => {
    mocks.useQueryStates.mockReturnValue([
      { ...noQueryState, subject: "dev-report-builder", routine: "all" },
      vi.fn(),
    ]);

    const html = renderTable([routineRow({ subjectLabel: "dev-report-builder" })]);

    expect(visibleText(html)).not.toContain("hidden by this view");
    expect(isHidden(rows(html)[1] ?? "")).toBe(false);
  });

  it("reconciles the shown, hidden and saved counts in one sentence", () => {
    const html = renderTable(
      [routineRow(), routineRow({ id: "audit-routine-2" }), auditEvent()],
      486,
    );
    const text = visibleText(html);

    expect(text).toContain(
      "1 of 3 rows on this page are shown and 2 are hidden as routine token rows; the CSV holds all 486 matching audit events.",
    );
    // The old pair of counts said a different thing on each side of the same page.
    expect(text).not.toContain("rows will be saved");
  });
});

describe("audit page bounds", () => {
  it("says where the log ends instead of claiming nothing matched", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noQueryState, page: 9 }, vi.fn()]);

    const text = visibleText(renderTable([], 50));

    expect(text).toContain(
      "This page is past the end of the log, which holds 50 audit events on 1 page.",
    );
    expect(text).toContain("Go to page 1");
    expect(text).not.toContain("No audit events match these filters.");
  });

  it("never prints a range that starts past its own end", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noQueryState, page: 9 }, vi.fn()]);

    const text = visibleText(renderTable([], 500));

    expect(text).toContain("401\u2013500 of 500");
    expect(text).not.toContain("1601\u2013500");
  });
});

describe("audit outcome counts", () => {
  it("counts what each option would leave, and the three add up to the page's total", () => {
    mocks.useQueryStates.mockReturnValue([
      {
        ...noQueryState,
        from: "2026-12-01",
        to: "2026-12-09",
        eventType: "machine_client.created",
        subject: "dev-invoice-sync",
      },
      vi.fn(),
    ]);

    const html = renderTable([auditEvent()], 481, { success: 470, denied: 8, failed: 3 });

    expect(visibleText(html)).toContain("success (470) · denied (8) · failed (3)");
    expect(470 + 8 + 3).toBe(481);
  });

  it("asks for each count with the same filters as the page, minus the outcome", () => {
    mocks.useQueryStates.mockReturnValue([
      {
        ...noQueryState,
        from: "2026-12-01",
        to: "2026-12-09",
        eventType: "machine_client.created",
        actorEmail: "alice@example.com",
        subject: "dev-invoice-sync",
      },
      vi.fn(),
    ]);

    renderTable([auditEvent()], 481, { success: 470, denied: 8, failed: 3 });
    const inputs = mocks.useQuery.mock.calls.map(
      ([query]) => (query as { input: AuditQueryInput }).input,
    );
    const page = inputs.find((input) => input?.pageSize !== 1);
    const counts = inputs.filter((input) => input?.pageSize === 1);

    expect(counts.map((input) => input?.outcome)).toEqual(["success", "denied", "failed"]);
    // One row each is enough to read a total, and the page itself still asks for a full page.
    expect(counts.map((input) => input?.pageSize)).toEqual([1, 1, 1]);
    expect(page?.pageSize).toBe(200);
    // A total does not depend on the sort, so the count calls leave it out.
    expect(counts.map((input) => input?.sort)).toEqual([undefined, undefined, undefined]);
    for (const count of counts) {
      expect(count?.from).toBe(page?.from);
      expect(count?.to).toBe(page?.to);
      expect(count?.eventType).toBe(page?.eventType);
      expect(count?.email).toBe(page?.email);
      expect(count?.subject).toBe(page?.subject);
    }
  });

  it("names the count beside the option and leaves it off until the count arrives", () => {
    expect(auditOutcomeOptions({ success: 470, denied: 8, failed: 3 })).toEqual([
      { value: "success", label: "success (470)" },
      { value: "denied", label: "denied (8)" },
      { value: "failed", label: "failed (3)" },
    ]);
    expect(auditOutcomeOptions({ success: 470 })).toEqual([
      { value: "success", label: "success (470)" },
      { value: "denied", label: "denied" },
      { value: "failed", label: "failed" },
    ]);
  });
});

describe("audit period presets", () => {
  const today = new Date("2026-12-12T09:14:00.000Z");

  it("fills both ends of the range for each period", () => {
    const presets = auditPeriodPresets(today);

    expect(presets.map((preset) => preset.label)).toEqual([
      "Today",
      "Last 7 days",
      "Last 30 days",
      "This quarter",
    ]);
    expect(presets.map((preset) => preset.getRange())).toEqual([
      { start: "2026-12-12", end: "2026-12-12" },
      { start: "2026-12-06", end: "2026-12-12" },
      { start: "2026-11-13", end: "2026-12-12" },
      { start: "2026-10-01", end: "2026-12-12" },
    ]);
  });

  it("names the zone the range is read in", () => {
    const html = renderTable([auditEvent()]);

    expect(html).toContain("From – to, in UTC");
  });

  it("echoes the resolved range beside the row count, both ends included", () => {
    mocks.useQueryStates.mockReturnValue([
      { ...noQueryState, from: "2026-12-01", to: "2026-12-09" },
      vi.fn(),
    ]);

    const html = renderTable([auditEvent()]);

    expect(visibleText(html)).toContain(
      "Period: 2026-12-01 00:00 UTC to 2026-12-09 23:59 UTC, both days included.",
    );
  });
});
