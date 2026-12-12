import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUDIT_UNRECORDED_GROUPS } from "../src/lib/audit-event-labels";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

// The table reads its rows from the list query and its filters from the URL, so those two are the
// only inputs replaced here: every assertion below is on the markup the component writes.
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
import AuditPage from "../src/app/admin/audit/page";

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
const storedMachineId = "cmxg2rcdd0006n401i10csvyk";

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
    subjectId: storedSkillId,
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

/** The details control of every data row, in row order. */
function detailNames(html: string) {
  return [...html.matchAll(/aria-label="Show details for ([^"]*)"/g)].map((match) => match[1]);
}

/** The row header cells' accessible names, one per row. */
function rowHeaderNames(html: string) {
  return [...html.matchAll(/<th\b[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => tag.includes('scope="row"'))
    .map((tag) => tag.match(/aria-label="([^"]*)"/)?.[1] ?? "");
}

/** The subject cell is the last column, so its cell is the last one of the row. */
function subjectCell(rowHtml: string) {
  return rowHtml.split("<td").at(-1) ?? "";
}

function rowHtml(html: string, index: number) {
  const rows = html.split("</tr>").slice(0, -1);
  return rows.slice(1)[index] ?? "";
}

beforeEach(() => {
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
});

describe("audit row action name", () => {
  it("carries the row's own time and subject, so two rows of one type differ", () => {
    const first = auditEvent({ id: "audit-1" });
    const second = auditEvent({
      id: "audit-2",
      occurredAt: "2026-12-12T10:41:00.000Z",
      metadata: { slug: "supplier-negotiation" },
      subjectId: "cmxg2rcdd0007n401i10csvyk",
      subjectLabel: "supplier-negotiation",
    });

    const names = rowHeaderNames(renderTable([first, second]));

    expect(names).toHaveLength(2);
    expect(new Set(names).size).toBe(2);
    expect(names[0]).toBe("expense-helper");
    expect(names[1]).toBe("supplier-negotiation");
    // The event type alone is what named 184 rows alike, so it cannot be the whole name.
    expect(names[0]).not.toBe("Skill added");
    // The expander names only its action, not the whole row.
    expect(detailNames(renderTable([first, second]))).toEqual(["this event", "this event"]);
  });

  it("keeps the name unique when two rows share a type and an instant", () => {
    const first = auditEvent({ id: "audit-1" });
    const second = auditEvent({
      id: "audit-2",
      metadata: { slug: "supplier-negotiation" },
      subjectId: "cmxg2rcdd0007n401i10csvyk",
      subjectLabel: "supplier-negotiation",
    });

    const names = rowHeaderNames(renderTable([first, second]));

    expect(names).toEqual(["expense-helper", "supplier-negotiation"]);
  });
});

describe("audit filter landmark", () => {
  it("wraps the filters in a labelled search landmark", () => {
    const html = renderTable([auditEvent()]);
    const landmark = html.match(/<div[^>]*role="search"[^>]*>/)?.[0];

    expect(landmark).toBeDefined();
    expect(landmark).toContain('aria-label="Audit log filters"');
  });

  it("names the client ids the actor box also matches", () => {
    const html = renderTable([auditEvent()]);

    expect(html).toContain('placeholder="User, actor or client id contains');
    // The column holds client ids on machine rows, so the box cannot promise only an email.
    expect(html).not.toContain("User / actor email contains");
  });
});

describe("audit table size", () => {
  it("declares the whole log's row count and each row's place in it", () => {
    const html = renderTable(
      [auditEvent({ id: "audit-1" }), auditEvent({ id: "audit-2", subjectLabel: "second" })],
      490,
    );

    // One page holds two rows of 490, and the header row is a row too.
    expect(html).toContain('aria-rowcount="491"');
    const indexes = [...html.matchAll(/<tr[^>]*aria-rowindex="(\d+)"/g)].map((match) =>
      Number(match[1]),
    );
    expect(indexes).toEqual([2, 3]);
  });

  it("renders no pager when the whole log fits on one page", () => {
    const html = renderTable([auditEvent({ id: "audit-1" }), auditEvent({ id: "audit-2" })]);

    expect(html).not.toContain('aria-label="Audit event pages"');
    expect(visibleText(html)).toContain("2 audit events in total.");
  });

  it("renders the pager once the log needs a second page", () => {
    const html = renderTable([auditEvent()], 490);

    expect(html).toContain('aria-label="Audit event pages"');
  });
});

describe("audit subject cell", () => {
  it("links a machine row to the machine's own page and keeps the log filter beside it", () => {
    const html = renderTable([
      auditEvent({
        eventType: "machine_client.created",
        subjectType: "machine_client",
        subjectId: storedMachineId,
        metadata: { clientId: "weldall-cli" },
        subjectLabel: "weldall-cli",
      }),
    ]);
    const cell = subjectCell(rowHtml(html, 0));

    expect(cell).toContain(`href="/admin/machines/${storedMachineId}"`);
    // The cell links on the subject alone: the log filter narrows to the object, not to one event.
    expect(cell).toContain('href="/admin/audit?subject=weldall-cli"');
    expect(cell).not.toContain("eventType=");
    expect(cell).toContain("Events in the log");
  });

  it("prints the object id under a label that only names the object's kind", () => {
    const html = renderTable([
      auditEvent({
        eventType: "login.provider.saved",
        subjectType: "login-provider",
        subjectId: "dev-idp",
        metadata: { providerId: "dev-idp" },
        subjectLabel: "Login provider",
      }),
    ]);
    const cell = subjectCell(rowHtml(html, 0));

    expect(cell).toContain("Login provider");
    expect(cell).toContain("<code>dev-idp</code>");
    expect(cell).toContain('href="/admin/login-providers/dev-idp"');
  });

  it("prints the CLI settings row's object id beside its route", () => {
    const html = renderTable([
      auditEvent({
        eventType: "cli_settings.updated",
        subjectType: "cli_settings",
        subjectId: "default",
        metadata: { changed: ["appendix"] },
        subjectLabel: "CLI",
      }),
    ]);
    const cell = subjectCell(rowHtml(html, 0));

    expect(cell).toContain("CLI");
    expect(cell).toContain("<code>default</code>");
    expect(cell).toContain('href="/admin/cli"');
  });

  it("prints a subject id once when the label already is that id", () => {
    const cell = subjectCell(
      rowHtml(
        renderTable([
          auditEvent({
            eventType: "id_jag.issued",
            subjectType: "id_jag",
            subjectId: "https://expenses.example.com",
            subjectLabel: "https://expenses.example.com",
          }),
        ]),
        0,
      ),
    );

    expect(cell.match(/https:\/\/expenses\.example\.com/g)).toHaveLength(1);
    expect(cell).not.toContain("<code>");
  });

  it("prints no opaque id where the label already names the object", () => {
    const cell = subjectCell(rowHtml(renderTable([auditEvent()]), 0));

    expect(visibleText(cell)).toContain("expense-helper");
    expect(cell).not.toContain("<code>");
    // The id may sit in a link's href; what a reader sees must not be the stored cuid.
    expect(visibleText(cell)).not.toContain(storedSkillId);
  });
});

describe("audit page gaps", () => {
  it("ends every unrecorded item with the surface that answers it", () => {
    const html = renderToStaticMarkup(<AuditPage />);
    const gaps = html.split("Not recorded here:").at(-1) ?? "";
    const items = [...gaps.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((match) =>
      visibleText(match[1]).replace(/\s+/g, " ").trim(),
    );

    expect(items).toHaveLength(AUDIT_UNRECORDED_GROUPS.length);
    for (const gap of AUDIT_UNRECORDED_GROUPS) {
      const rendered = items.find((item) => item.startsWith(gap));
      expect(rendered, gap).toBeDefined();
      const nextStep = (rendered ?? "").slice(gap.length).trim();
      // One sentence, and it names where the answer does live rather than stopping at the gap.
      expect(nextStep.endsWith("."), gap).toBe(true);
      expect(nextStep.split(". ")).toHaveLength(1);
      expect(nextStep, gap).toMatch(/login provider|connections page/i);
    }
  });
});
