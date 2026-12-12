import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditEventType } from "../src/lib/audit";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
  listAuditEvents: vi.fn(),
  listUserAuditEvents: vi.fn(),
  requireAdminUser: vi.fn(),
  getSession: vi.fn(),
  auditEventCreate: vi.fn(),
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
  listUserAuditEvents: mocks.listUserAuditEvents,
  requireAdminUser: mocks.requireAdminUser,
}));
vi.mock("../src/server/auth/auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("../src/server/machines/service", () => ({ listMachineClients: mocks.listMachineClients }));
vi.mock("../src/server/connectors/core/connections", () => ({
  listConnections: mocks.listConnections,
}));
vi.mock("@weldall/db", () => ({
  Prisma: {},
  db: {
    auditEvent: { create: mocks.auditEventCreate },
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
import { GET as exportAuditCsv } from "../src/app/admin/audit/export/route";
import AdminIndex from "../src/app/admin/page";
import { AUDIT_EVENT_COPY } from "../src/lib/audit-event-labels";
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

/** The label of every filter control, in the order the bar renders them. */
function filterLabels(html: string): string[] {
  return [...html.matchAll(/<label[^>]*>([^<]*)<\/label>/g)].map((match) => match[1]);
}

/** The name each column header announces, which is also the text it prints. */
function columnLabels(html: string): string[] {
  const head = /<thead[\s\S]*?<\/thead>/u.exec(html)?.[0] ?? "";
  return [...head.matchAll(/<th[^>]*aria-label="([^"]*)"/g)].map((match) => match[1]);
}

/** The route's own request, so a test can name the query the browser would send. */
function exportRequest(query = ""): Request {
  return new Request(`http://localhost/admin/audit/export${query}`, {
    headers: { "x-request-id": "request-export-1" },
  });
}

beforeEach(() => {
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
  mocks.useQuery.mockReturnValue({
    data: { items: [auditEvent()], total: 1 },
    error: null,
    isPending: false,
  });
  mocks.listAuditEvents.mockReset().mockResolvedValue({ items: [auditEvent()], total: 1 });
  mocks.listUserAuditEvents.mockReset().mockResolvedValue({ items: [], total: 0 });
  mocks.requireAdminUser.mockReset().mockResolvedValue({
    id: "user-1",
    email: "alice@example.com",
  });
  mocks.getSession.mockReset().mockResolvedValue({ user: { id: "user-1" } });
  mocks.auditEventCreate.mockReset().mockResolvedValue({});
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

describe("audit export file", () => {
  it("names its row count, period and filters above the header", async () => {
    mocks.listAuditEvents.mockResolvedValue({
      items: [auditEvent(), auditEvent({ id: "audit-2" })],
      total: 2,
    });

    const response = await exportAuditCsv(
      exportRequest(
        "?from=2026-12-01T00:00:00.000Z&to=2026-12-09T23:59:59.999Z&eventType=id_jag.issued&subject=weldall-cli",
      ),
    );
    const csv = await response.text();
    const lines = csv.split("\r\n");

    expect(lines).toContain("# rows: 2");
    expect(lines).toContain(
      "# period: 2026-12-01T00:00:00.000Z to 2026-12-09T23:59:59.999Z, both UTC",
    );
    expect(lines).toContain("# filters: eventType=id_jag.issued, subject=weldall-cli");
    expect(lines).toContainEqual(expect.stringMatching(/^# exported by: alice@example\.com at /));
    // The comment lines sit above the header, which stays the first line of data.
    expect(lines.find((line) => !line.startsWith("#"))).toBe(
      "occurred_at,event_type,event,actor_type,actor,actor_email,client_id,outcome,reason,object,object_type,request_id,correlation_id,details",
    );
  });

  it("says so when no filter and no period narrowed the file", async () => {
    const csv = await (await exportAuditCsv(exportRequest())).text();

    expect(csv).toContain("# period: all time, no date filter");
    expect(csv).toContain("# filters: none");
  });

  it("keeps a filter value on one line", async () => {
    const csv = await (
      await exportAuditCsv(exportRequest(`?subject=${encodeURIComponent("a\nb")}`))
    ).text();

    expect(csv).toContain("# filters: subject=a b");
    expect(csv.split("\r\n").filter((line) => line.startsWith("#"))).toHaveLength(5);
  });
});

describe("audit export record", () => {
  it("records the actor, the filter set and the row count", async () => {
    mocks.listAuditEvents.mockResolvedValue({
      items: [auditEvent(), auditEvent({ id: "audit-2" })],
      total: 2,
    });

    const response = await exportAuditCsv(
      exportRequest(
        "?eventType=id_jag.issued&outcome=denied&subject=weldall-cli&sort=occurredAt.asc",
      ),
    );

    expect(response.status).toBe(200);
    expect(mocks.auditEventCreate).toHaveBeenCalledTimes(1);
    expect(mocks.auditEventCreate.mock.calls[0]?.[0].data).toMatchObject({
      eventType: "audit.exported",
      actorType: "user",
      actorId: "user-1",
      actorEmail: "alice@example.com",
      requestId: "request-export-1",
      outcome: "success",
      metadata: {
        filters: {
          eventType: "id_jag.issued",
          outcome: "denied",
          subject: "weldall-cli",
          sort: "occurredAt.asc",
        },
        rowCount: 2,
      },
    });
  });

  it("refuses to hand out a file it could not record", async () => {
    mocks.auditEventCreate.mockRejectedValue(new Error("audit store unavailable"));

    const response = await exportAuditCsv(exportRequest());

    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("occurred_at");
  });

  it("records nothing for a caller who is not an administrator", async () => {
    mocks.requireAdminUser.mockRejectedValue(new Error("Administrator access is required."));

    const response = await exportAuditCsv(exportRequest());

    expect(response.status).toBe(403);
    expect(mocks.auditEventCreate).not.toHaveBeenCalled();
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

  it("names each filter after the column it filters", () => {
    const html = renderTable();
    const filterBar = html.slice(html.indexOf("admin-audit-filters"), html.indexOf("<table"));
    // The two time controls narrow the Occurred column to an hour, so they carry their own names.
    const timeLabels = ["From time", "To time"];
    const columnFilters = filterLabels(filterBar).filter((label) => !timeLabels.includes(label));

    // The bar and the header order their controls differently, so only the words are compared.
    expect(columnFilters.sort()).toEqual(columnLabels(html).sort());
    expect(filterLabels(filterBar)).toEqual(expect.arrayContaining(timeLabels));
  });

  it("keeps the URL parameter on the same word", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noQueryState, subject: "weldall-cli" }, vi.fn()]);

    expect(exportHref(renderTable()).get("subject")).toBe("weldall-cli");
  });
});

describe("one event vocabulary", () => {
  it("prints one name per event in the row, the filter and the overview", async () => {
    for (const eventType of [
      "id_jag.issued",
      "cli_settings.updated",
      "login.provider.saved",
    ] as const) {
      const label = AUDIT_EVENT_COPY[eventType].label;
      mocks.useQuery.mockReturnValue({
        data: { items: [auditEvent({ eventType })], total: 1 },
        error: null,
        isPending: false,
      });
      mocks.listAuditEvents.mockResolvedValue({ items: [auditEvent({ eventType })], total: 1 });

      const table = renderTable();

      expect(visibleText(tableBody(table)), eventType).toContain(label);
      expect(table, eventType).toContain(`${label} (${eventType})`);
      expect(visibleText(renderToStaticMarkup(await AdminIndex())), eventType).toContain(label);
    }
  });

  it("keeps no second name for the desktop grant events", () => {
    expect(renderTable()).not.toContain("Desktop client access grant");
  });

  it("names each overview filter link by the value it filters to, and states the window", async () => {
    mocks.listAuditEvents.mockResolvedValue({
      items: [
        auditEvent({ subjectLabel: "dev-invoice-sync" }),
        auditEvent({
          id: "audit-2",
          eventType: "login.provider.saved",
          subjectId: "provider-1",
          subjectLabel: null,
          actorEmail: "bob@example.com",
        }),
        auditEvent({
          id: "audit-3",
          eventType: "login.provider.saved",
          subjectId: "provider-2",
          subjectLabel: null,
          actorEmail: "carol@example.com",
        }),
        auditEvent({
          id: "audit-4",
          eventType: "skill.created",
          subjectId: null,
          subjectLabel: null,
          actorEmail: null,
        }),
      ],
      total: 4,
    });

    const html = renderToStaticMarkup(await AdminIndex());
    const text = visibleText(html);

    expect(text).toContain("Filtered log: dev-invoice-sync");
    expect(text).toContain("Filtered log: events by bob@example.com");
    expect(text).toContain("Filtered log: events by carol@example.com");
    expect(text).toContain("Filtered log: Skill added events");
    // Two rows of one event type used to share the event's name, so neither link said what it
    // opened. Only the row that carries no object and no actor still falls back to the type.
    expect(html.match(/>Filtered log: Login provider saved</g)).toBeNull();
    expect(text).toContain("The newest five events, with no date limit.");
    expect(html).toContain("subject=dev-invoice-sync");
  });
});

describe("ID-JAG rows", () => {
  it("prints the label, then the raw code underneath it", () => {
    const text = visibleText(tableBody(renderTable()));

    expect(text.indexOf("ID-JAG issued")).toBeGreaterThan(-1);
    expect(text.indexOf("id_jag.issued")).toBeGreaterThan(text.indexOf("ID-JAG issued"));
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
