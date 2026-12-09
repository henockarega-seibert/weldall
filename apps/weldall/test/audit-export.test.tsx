import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditEventType } from "../src/lib/audit";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
  listAuditEvents: vi.fn(),
  listUsers: vi.fn(),
  listResources: vi.fn(),
  listMachineClients: vi.fn(),
  listConnections: vi.fn(),
  loginProviders: vi.fn(),
  groupProviders: vi.fn(),
  groupAssignments: vi.fn(),
  scopeAssignments: vi.fn(),
}));

// The link and the parser are two halves of one contract, so the real service stays and only the
// database reads are replaced.
vi.mock("../src/server/audit/service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/server/audit/service")>()),
  listAuditEvents: mocks.listAuditEvents,
}));
vi.mock("../src/server/admin/service", () => ({
  listResources: mocks.listResources,
  listUsers: mocks.listUsers,
}));
vi.mock("../src/server/machines/service", () => ({ listMachineClients: mocks.listMachineClients }));
vi.mock("../src/server/connectors/core/connections", () => ({
  listConnections: mocks.listConnections,
}));
vi.mock("@weldall/db", () => ({
  Prisma: {},
  db: {
    emailScopeAssignment: { findMany: mocks.scopeAssignments },
    groupProvider: { findMany: mocks.groupProviders },
    groupScopeAssignment: { findMany: mocks.groupAssignments },
    loginProvider: { findMany: mocks.loginProviders },
  },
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

import { AuditEventsTable } from "../src/app/admin/audit/audit-events-table";
import AdminIndex from "../src/app/admin/page";
import { parseAuditExportQuery, type AuditEventRecord } from "../src/server/audit/service";

const ID_JAG_DEFINITION =
  "An ID-JAG is the short-lived signed grant Weldall gives a desktop client so it can obtain access to one downstream service, and one row means one client received one.";
const SCOPE_DEFINITION =
  "A scope is a named permission, such as weldall:administer, that a person or a machine client must hold before Weldall allows the action it names.";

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

function auditEvent(overrides: Partial<AuditEventRecord> = {}): AuditEventRecord {
  return {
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
    subjectType: "id_jag",
    subjectId: "weldall-cli-at-expenses",
    metadata: {},
    subjectLabel: "weldall-cli-at-expenses",
    ...overrides,
  };
}

function renderTable(userId?: string) {
  return renderToStaticMarkup(<AuditEventsTable {...(userId ? { userId } : {})} />);
}

/** The link as the browser sees it: attribute escaping undone, query kept as written. */
function exportHref(html: string): URLSearchParams {
  const match = html.match(/href="([^"]*\/admin\/audit\/export[^"]*)"/);
  if (!match) throw new Error("the table renders no export link");
  return new URLSearchParams(match[1].replace(/&amp;/g, "&").split("?")[1]);
}

function tableBody(html: string): string {
  return html.slice(html.indexOf("<tbody"));
}

/** What a reader sees: text nodes only, so an aria-label cannot stand in for a printed name. */
function visibleText(html: string): string {
  return [...html.matchAll(/>([^<>]+)</g)].map((match) => match[1]).join(" ");
}

beforeEach(() => {
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
  mocks.useQuery.mockReturnValue({
    data: { items: [auditEvent()], total: 1 },
    error: null,
    isPending: false,
  });
  mocks.listAuditEvents.mockReset().mockResolvedValue({ items: [auditEvent()], total: 1 });
  mocks.listUsers.mockReset().mockResolvedValue({ items: [], total: 1 });
  mocks.listResources.mockReset().mockResolvedValue({ items: [], total: 1 });
  mocks.listMachineClients.mockReset().mockResolvedValue([]);
  mocks.listConnections.mockReset().mockResolvedValue([]);
  mocks.loginProviders.mockReset().mockResolvedValue([]);
  mocks.groupProviders.mockReset().mockResolvedValue([]);
  mocks.groupAssignments.mockReset().mockResolvedValue([]);
  mocks.scopeAssignments.mockReset().mockResolvedValue([]);
});

describe("audit export link", () => {
  it("carries every filter the table is showing", () => {
    mocks.useQueryStates.mockReturnValue([
      {
        ...noQueryState,
        from: "2026-12-01",
        to: "2026-12-09",
        eventType: "id_jag.issued",
        outcome: "denied",
        actorEmail: "alice@example.com",
        subject: "weldall-cli",
        sort: [{ id: "occurredAt", desc: false }],
      },
      vi.fn(),
    ]);

    const params = exportHref(renderTable());

    expect(Object.fromEntries(params)).toEqual({
      sort: "occurredAt.asc",
      from: "2026-12-01T00:00:00.000Z",
      to: "2026-12-09T23:59:59.999Z",
      eventType: "id_jag.issued",
      outcome: "denied",
      email: "alice@example.com",
      subject: "weldall-cli",
    });
  });

  it("reads back as the filter set the export route applies", () => {
    mocks.useQueryStates.mockReturnValue([
      {
        ...noQueryState,
        from: "2026-12-01",
        to: "2026-12-09",
        eventType: "id_jag.issued",
        outcome: "denied",
        actorEmail: "alice@example.com",
        subject: "weldall-cli",
      },
      vi.fn(),
    ]);

    // The route parses the same query the link writes, so the file holds the filtered rows.
    expect(parseAuditExportQuery(exportHref(renderTable()))).toEqual({
      sort: "occurredAt.desc",
      from: "2026-12-01T00:00:00.000Z",
      to: "2026-12-09T23:59:59.999Z",
      eventType: "id_jag.issued",
      outcome: "denied",
      email: "alice@example.com",
      subject: "weldall-cli",
    });
  });

  it("scopes the file to the user whose log it is", () => {
    mocks.useQueryStates.mockReturnValue([
      { ...noQueryState, actorEmail: "ignored@example.com" },
      vi.fn(),
    ]);

    const params = exportHref(renderTable("user-1"));

    expect(params.get("userId")).toBe("user-1");
    expect(params.has("email")).toBe(false);
  });

  it("carries only the sort when no filter is set", () => {
    expect(Object.fromEntries(exportHref(renderTable()))).toEqual({
      sort: "occurredAt.desc",
    });
  });

  it("labels the link as the rows beside it", () => {
    expect(renderTable()).toContain("Save these audit rows as CSV");
  });
});

describe("audit subject naming", () => {
  it("uses Subject for the filter label, its placeholder and the column", () => {
    const html = renderTable();

    expect(html).toMatch(/<label[^>]*>Subject<\/label>/);
    expect(html).toContain('placeholder="Subject, key or client id…"');
    expect(html).toContain('aria-label="Subject"');
    expect(html).not.toContain("Object, key or client id");
  });

  it("keeps the URL parameter on the same word", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noQueryState, subject: "weldall-cli" }, vi.fn()]);

    expect(exportHref(renderTable()).get("subject")).toBe("weldall-cli");
  });
});

describe("ID-JAG rows", () => {
  it("prints a plain name before the acronym and the raw code", () => {
    const body = tableBody(renderTable());
    const text = visibleText(body);

    const plain = text.indexOf("Desktop client access grant issued");
    const acronym = text.indexOf("ID-JAG issued");

    expect(plain).toBeGreaterThan(-1);
    expect(acronym).toBeGreaterThan(plain);
    expect(text.indexOf("id_jag.issued")).toBeGreaterThan(acronym);
  });

  it("defines the acronym once above the rows", () => {
    const html = renderTable();

    expect(html.split(ID_JAG_DEFINITION)).toHaveLength(2);
  });

  it("prints no definition when no row carries the acronym", () => {
    mocks.useQuery.mockReturnValue({
      data: { items: [auditEvent({ eventType: "skill.created" })], total: 1 },
      error: null,
      isPending: false,
    });

    expect(renderTable()).not.toContain(ID_JAG_DEFINITION);
  });
});

describe("admin overview copy", () => {
  it("says what a scope is where the access chain first uses the word", async () => {
    const html = renderToStaticMarkup(await AdminIndex());

    expect(html).toContain(SCOPE_DEFINITION);
    expect(html.indexOf(SCOPE_DEFINITION)).toBeLessThan(html.indexOf(">Login providers<"));
  });

  it("defines ID-JAG where the overview prints its rows", async () => {
    mocks.listAuditEvents.mockResolvedValue({
      items: [auditEvent({ eventType: "id_jag.issued" as AuditEventType })],
      total: 1,
    });

    const html = renderToStaticMarkup(await AdminIndex());

    expect(html).toContain(ID_JAG_DEFINITION);
  });
});
