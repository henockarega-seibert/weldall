import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatAuditTimestamp } from "../src/lib/audit-event-labels";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
  listAuditEvents: vi.fn(),
  listUserAuditEvents: vi.fn(),
  listUsers: vi.fn(),
  listResources: vi.fn(),
  listMachineClients: vi.fn(),
  listConnections: vi.fn(),
  getSession: vi.fn(),
  requireAdminUser: vi.fn(),
  loginProviders: vi.fn(),
  groupProviders: vi.fn(),
  groupAssignments: vi.fn(),
  scopeAssignments: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
}));

// The label, the filter rule and the file are what this slice adds, so the real module stays and
// only the database read is replaced.
vi.mock("../src/server/audit/service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/server/audit/service")>()),
  listAuditEvents: mocks.listAuditEvents,
}));
vi.mock("../src/server/admin/service", () => ({
  listResources: mocks.listResources,
  listUserAuditEvents: mocks.listUserAuditEvents,
  listUsers: mocks.listUsers,
  requireAdminUser: mocks.requireAdminUser,
}));
vi.mock("../src/server/machines/service", () => ({
  listMachineClients: mocks.listMachineClients,
}));
vi.mock("../src/server/connectors/core/connections", () => ({
  listConnections: mocks.listConnections,
}));
vi.mock("../src/server/auth/auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("@weldall/db", () => ({
  Prisma: {},
  db: {
    auditEvent: { create: vi.fn(), findMany: mocks.findMany, count: mocks.count },
    emailScopeAssignment: { findMany: mocks.scopeAssignments },
    groupProvider: { findMany: mocks.groupProviders },
    groupScopeAssignment: { findMany: mocks.groupAssignments },
    loginProvider: { findMany: mocks.loginProviders },
  },
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.useQuery,
  useMutation: () => ({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({ admin: { auditEvents: { list: { queryOptions: () => ({}) } } } }),
}));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: () => ({}) }),
  parseAsInteger: { withDefault: () => ({}) },
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: mocks.useQueryStates,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));

import { AuditEventsTable } from "../src/app/admin/audit/audit-events-table";
import AuditPage from "../src/app/admin/audit/page";
import { GET as downloadAuditCsv } from "../src/app/admin/audit/export/route";
import AdminIndex from "../src/app/admin/page";
import {
  auditCsv,
  auditSubjectLabel,
  auditSubjectMatches,
  parseAuditExportQuery,
  type AuditEventRecord,
} from "../src/server/audit/service";

const storedScopeId = "cmxg2rcdd0004n401i10csvyk";
const storedTokenId = "00000000-0000-4000-8000-000000000001";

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
    eventType: "resource_scopes.replaced",
    occurredAt: "2026-12-12T09:14:00.000Z",
    actorType: "user",
    actorId: "user-1",
    actorEmail: "alice@example.com",
    clientId: null,
    requestId: "request-1",
    correlationId: null,
    outcome: "success",
    reasonCode: null,
    subjectType: "scope_definition",
    subjectId: storedScopeId,
    metadata: {
      before: { key: "downstream-resource-expenses" },
      after: { key: "downstream-resource-expenses" },
    },
    subjectLabel: "downstream-resource-expenses",
    ...overrides,
  };
}

function renderTable() {
  return renderToStaticMarkup(<AuditEventsTable />);
}

function visibleText(html: string) {
  return [...html.matchAll(/>([^<>]+)</g)]
    .map((match) => match[1])
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The subject is the last column, so its cell is the last one in the last row of the table. */
function subjectCell(html: string) {
  return html.split("<tr").at(-1)?.split("<td").at(-1) ?? "";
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
  mocks.listUsers.mockReset().mockResolvedValue({ items: [], total: 1 });
  mocks.listResources.mockReset().mockResolvedValue({ items: [], total: 1 });
  mocks.listMachineClients.mockReset().mockResolvedValue([]);
  mocks.listConnections.mockReset().mockResolvedValue([]);
  mocks.getSession.mockReset().mockResolvedValue({ user: { id: "admin-1" } });
  mocks.requireAdminUser.mockReset().mockResolvedValue({ id: "admin-1", email: "a@example.com" });
  mocks.loginProviders.mockReset().mockResolvedValue([]);
  mocks.groupProviders.mockReset().mockResolvedValue([]);
  mocks.groupAssignments.mockReset().mockResolvedValue([]);
  mocks.scopeAssignments.mockReset().mockResolvedValue([]);
  mocks.findMany.mockReset().mockResolvedValue([]);
  mocks.count.mockReset().mockResolvedValue(0);
});

describe("audit row subject", () => {
  it("names the stored object instead of the cuid the event was written with", () => {
    const cases: Array<[string, string, unknown, string]> = [
      [
        "scope_definition",
        storedScopeId,
        { before: null, after: { key: "downstream-resource-expenses" } },
        "downstream-resource-expenses",
      ],
      [
        "scope_definition",
        storedScopeId,
        { before: { key: "retired-scope" }, after: null },
        "retired-scope",
      ],
      [
        "downstream_resource",
        storedScopeId,
        { before: null, after: { key: "downstream-resource-expenses" } },
        "downstream-resource-expenses",
      ],
      ["skill", storedScopeId, { slug: "expense-helper" }, "expense-helper"],
      ["machine_key", storedScopeId, { clientId: "weldall-cli" }, "weldall-cli"],
      ["machine_access_token", storedScopeId, { clientId: "weldall-cli" }, "weldall-cli"],
      ["id_jag", storedTokenId, { targetClientId: "weldall-cli" }, "weldall-cli"],
      [
        "email_scope_assignment",
        storedScopeId,
        { normalizedEmail: "bob@example.com" },
        "bob@example.com",
      ],
      [
        "group_scope_assignment",
        storedScopeId,
        { providerKey: "entra", groupId: "groups-ops" },
        "entra/groups-ops",
      ],
      ["group_provider", storedScopeId, { providerKey: "entra" }, "entra"],
      ["connector", storedScopeId, { connectionKey: "atlassian-work" }, "atlassian-work"],
      ["iac_workspace", storedScopeId, { workspaceName: "default" }, "default"],
    ];

    for (const [subjectType, subjectId, metadata, expected] of cases) {
      expect(auditSubjectLabel({ subjectType, subjectId, metadata }), subjectType).toBe(expected);
    }
  });

  it("keeps a subject id that already reads as a name", () => {
    expect(
      auditSubjectLabel({
        subjectType: "resource",
        subjectId: "https://expenses.example.com",
        metadata: {},
      }),
    ).toBe("https://expenses.example.com");
  });

  it("names an object the metadata does not hold by its kind, never by an opaque id", () => {
    expect(
      auditSubjectLabel({ subjectType: "login-provider", subjectId: storedTokenId, metadata: {} }),
    ).toBe("Login provider");
    expect(
      auditSubjectLabel({ subjectType: "cli_settings", subjectId: "default", metadata: {} }),
    ).toBe("CLI");
    expect(auditSubjectLabel({ subjectType: null, subjectId: null, metadata: {} })).toBeNull();
  });

  it("shows the object name in the table instead of the stored id", () => {
    const html = renderTable();

    expect(visibleText(html)).toContain("downstream-resource-expenses");
    expect(html).not.toContain(storedScopeId);
  });

  it("reproduces the filtered view from the object filter alone", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noQueryState, subject: "expenses" }, vi.fn()]);
    mocks.useQuery.mockReturnValue({
      data: {
        items: [
          auditEvent({ id: "audit-1" }),
          auditEvent({
            id: "audit-2",
            eventType: "skill.created",
            subjectType: "skill",
            subjectId: "cmxg2rcdd0005n401i10csvyk",
            subjectLabel: "expense-helper",
          }),
        ],
        total: 2,
      },
      error: null,
      isPending: false,
    });

    const html = renderTable();

    // The query filters the log, so the rows the server returned are the rows shown, and the status
    // says so in the log's own words rather than counting a page-local subset.
    expect(visibleText(html)).toContain("downstream-resource-expenses");
    expect(visibleText(html)).toContain("2 events in the log match “expenses”.");
    expect(auditSubjectMatches(auditEvent(), "expenses")).toBe(true);
    expect(
      auditSubjectMatches(auditEvent({ subjectLabel: null, subjectId: null }), "expenses"),
    ).toBe(false);
  });
});

describe("audit row subject link", () => {
  it("opens the log filtered to the subject the cell names, not to one event type", () => {
    const cell = subjectCell(renderTable());

    // The cell names one object; its link opens that object's whole history, so the filter it
    // carries is the name the cell prints and nothing narrower.
    expect(cell).toContain('href="/admin/audit?subject=downstream-resource-expenses"');
    expect(cell).not.toContain("eventType=");
    expect(cell).toMatch(
      /<a[^>]+href="\/admin\/audit\?subject=downstream-resource-expenses"[^>]*>[\s\S]*?downstream-resource-expenses[\s\S]*?<\/a>/,
    );
  });

  it("keeps the overview's own link to the same object's events", async () => {
    const overviewHtml = renderToStaticMarkup(await AdminIndex());

    // The overview shows one event of one type, so its link names that type as well.
    expect(overviewHtml).toContain(
      'href="/admin/audit?eventType=resource_scopes.replaced&amp;subject=downstream-resource-expenses"',
    );
  });

  it("names the key id on a machine row, beside the client it filters to", () => {
    const kid = "key-2026-12-01-expenses";
    mocks.useQuery.mockReturnValue({
      data: {
        items: [
          auditEvent({
            eventType: "machine_key.registered",
            subjectType: "machine_key",
            subjectLabel: "weldall-cli",
            metadata: {
              clientId: "weldall-cli",
              kid,
              revokedAt: null,
              thumbprint: "a".repeat(43),
            },
          }),
        ],
        total: 1,
      },
      error: null,
      isPending: false,
    });

    const cell = subjectCell(renderTable());

    // Two active keys of one client read alike without it, so the id the payload holds is printed.
    expect(cell).toContain(`<code>${kid}</code>`);
    expect(cell).toContain('href="/admin/audit?subject=weldall-cli"');
  });

  it("prints no key id on a row whose payload carries none", () => {
    const cell = subjectCell(renderTable());

    expect(cell).toContain("downstream-resource-expenses");
    expect(cell).not.toContain("<code>");
  });

  it("links a person row to the assignments filtered to that person", () => {
    mocks.useQuery.mockReturnValue({
      data: {
        items: [
          auditEvent({
            eventType: "user_scopes.replaced",
            subjectType: "email_scope_assignment",
            subjectLabel: "alice@example.com",
            metadata: { normalizedEmail: "alice@example.com" },
          }),
        ],
        total: 1,
      },
      error: null,
      isPending: false,
    });

    const cell = subjectCell(renderTable());

    expect(cell).toContain('href="/admin/assignments?q=alice%40example.com"');
    // The subject still opens the log filtered to the same person.
    expect(cell).toContain('href="/admin/audit?subject=alice%40example.com"');
  });

  it("leaves a row that names no person without an assignment link", () => {
    const cell = subjectCell(renderTable());

    expect(cell).toContain("downstream-resource-expenses");
    expect(cell).not.toContain("/admin/assignments?");
  });
});

describe("audit row evidence link", () => {
  it("links a recent event to the log filtered to its own object", async () => {
    mocks.listAuditEvents.mockResolvedValue({ items: [auditEvent()], total: 1 });

    const html = renderToStaticMarkup(await AdminIndex());

    expect(html).toContain(
      'href="/admin/audit?eventType=resource_scopes.replaced&amp;subject=downstream-resource-expenses"',
    );
    expect(visibleText(html)).toContain("downstream-resource-expenses");
    expect(html).toContain('href="/admin/audit"');
  });

  it("filters by the actor when the event names no object", async () => {
    mocks.listAuditEvents.mockResolvedValue({
      items: [auditEvent({ subjectType: null, subjectId: null, subjectLabel: null })],
      total: 1,
    });

    const html = renderToStaticMarkup(await AdminIndex());

    expect(html).toContain(
      'href="/admin/audit?eventType=resource_scopes.replaced&amp;email=alice%40example.com"',
    );
  });
});

describe("audit row timestamp", () => {
  it("carries the machine-readable instant and prints the zone it is shown in", () => {
    const event = auditEvent();
    const html = renderTable();
    const shown = html.match(/<time[^>]*datetime="([^"]+)"[^>]*>([^<]*)<\/time>/i);

    expect(shown?.[1]).toBe(event.occurredAt);
    expect(shown?.[2]).toBe(formatAuditTimestamp(event.occurredAt));
    const zone = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" })
      .formatToParts(new Date(event.occurredAt))
      .find((part) => part.type === "timeZoneName")?.value;
    expect(zone).toBeTruthy();
    expect(shown?.[2]).toContain(zone);
  });
});

describe("audit fixture marker legend", () => {
  it("defines the marker once beside the rows that repeat it", () => {
    mocks.useQuery.mockReturnValue({
      data: {
        items: [
          auditEvent({ actorEmail: "alice@example.com" }),
          auditEvent({ id: "audit-2", actorEmail: "carol@example.com" }),
        ],
        total: 2,
      },
      error: null,
      isPending: false,
    });

    const html = renderTable();
    const legend = html.split('aria-label="Audit row marker legend"')[1]?.split("<table")[0] ?? "";
    const legendText = visibleText(legend);

    // One label: the marker's words are printed once, and the sentence beside it does not repeat them.
    expect(legendText).toContain("Test data");
    expect(legendText.match(/\bTest\b/g)).toHaveLength(1);
    expect(legend.match(/data-fixture="true"/g)).toHaveLength(1);
    // One definition sentence, printed once even though the marker repeats on both rows.
    expect(legendText).toContain("Rows carrying this marker are fixture accounts");
    expect(legendText).toContain("example.com");
    expect(html.match(/Rows carrying this marker are fixture accounts/g)).toHaveLength(1);
    // The rows keep the marker the legend explains: two rows plus the legend itself.
    expect(html.match(/data-fixture="true"/g)).toHaveLength(3);
  });

  it("prints no legend on a page where no row carries the marker", () => {
    mocks.useQuery.mockReturnValue({
      data: { items: [auditEvent({ actorEmail: "ops@seibert.example" })], total: 1 },
      error: null,
      isPending: false,
    });

    const html = renderTable();

    expect(html).not.toContain("Audit row marker legend");
    expect(html).not.toContain("data-fixture");
  });
});

describe("audit export", () => {
  it("reads the table's filters from the link", () => {
    const query = parseAuditExportQuery(
      new URLSearchParams({
        email: "alice@example.com",
        eventType: "skill.created",
        from: "2026-12-09T00:00:00.000Z",
        sort: "occurredAt.asc",
        subject: "expense-helper",
        to: "2026-12-09T23:59:59.999Z",
      }),
    );

    expect(query).toEqual({
      email: "alice@example.com",
      eventType: "skill.created",
      from: "2026-12-09T00:00:00.000Z",
      sort: "occurredAt.asc",
      subject: "expense-helper",
      to: "2026-12-09T23:59:59.999Z",
    });
    expect(parseAuditExportQuery(new URLSearchParams()).sort).toBe("occurredAt.desc");
    expect(parseAuditExportQuery(new URLSearchParams({ eventType: "not.an.event" }))).toBeNull();
  });

  it("writes the filtered rows as CSV with the object name in place of the cuid", () => {
    const csv = auditCsv([
      auditEvent(),
      auditEvent({
        id: "audit-2",
        eventType: "skill.created",
        subjectType: "skill",
        subjectId: "cmxg2rcdd0005n401i10csvyk",
        subjectLabel: "expense-helper, beta",
        metadata: { slug: "expense-helper" },
      }),
    ]);
    const [header, first, second] = csv.split("\r\n");

    expect(header).toBe(
      "occurred_at,event_type,event,actor_type,actor,actor_email,client_id,outcome,reason,object,object_type,request_id,correlation_id,details",
    );
    expect(first).toContain("downstream-resource-expenses");
    expect(first).not.toContain(storedScopeId);
    // A comma inside the object name is quoted, not left to split the row.
    expect(second).toContain('"expense-helper, beta"');
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("downloads the rows under the active filters", async () => {
    mocks.requireAdminUser.mockResolvedValue({ id: "admin-1", email: "alice@example.com" });
    const request = new Request(
      "https://weldall.example.com/admin/audit/export?eventType=resource_scopes.replaced&subject=expenses",
    );

    const response = await downloadAuditCsv(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="audit-events-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(mocks.listAuditEvents).toHaveBeenCalledWith({
      eventType: "resource_scopes.replaced",
      from: undefined,
      page: 1,
      pageSize: 200,
      sort: "occurredAt.desc",
      to: undefined,
      outcome: undefined,
    });
    expect(await response.text()).toContain("downstream-resource-expenses");
  });

  it("refuses a reader who is not an administrator", async () => {
    mocks.getSession.mockResolvedValue(null);

    expect(
      (await downloadAuditCsv(new Request("https://weldall.example.com/admin/audit/export")))
        .status,
    ).toBe(401);

    mocks.getSession.mockResolvedValue({ user: { id: "admin-1" } });
    mocks.requireAdminUser.mockRejectedValue(new Error("Administrator access is required."));
    const denied = await downloadAuditCsv(
      new Request("https://weldall.example.com/admin/audit/export"),
    );

    expect(denied.status).toBe(403);
    expect(mocks.listAuditEvents).not.toHaveBeenCalled();
  });

  it("puts the active filters into the table's save link", () => {
    mocks.useQueryStates.mockReturnValue([
      { ...noQueryState, eventType: "skill.created", subject: "expense-helper" },
      vi.fn(),
    ]);

    const html = renderTable();

    expect(html).toContain(
      'href="/admin/audit/export?sort=occurredAt.desc&amp;eventType=skill.created&amp;subject=expense-helper"',
    );
    expect(visibleText(html)).toContain("Save CSV");
  });
});

describe("audit period hour", () => {
  it("reads an hour from the URL and prints it beside the rows", () => {
    mocks.useQueryStates.mockReturnValue([
      { ...noQueryState, from: "2026-12-01T21:00:00.000Z", to: "2026-12-09T23:00:00.000Z" },
      vi.fn(),
    ]);

    const html = renderTable();

    // The URL names an instant, so the page prints the hour it holds rather than the whole day.
    expect(visibleText(html)).toContain(
      "Period: 2026-12-01 21:00 UTC to 2026-12-09 23:00 UTC, both ends included.",
    );
    // Both controls show the hour the URL carries, and the download keeps it.
    expect(html).toContain('value="21:00"');
    expect(html).toContain('value="23:00"');
    expect(html).toContain("from=2026-12-01T21%3A00%3A00.000Z");
    expect(html).toContain("to=2026-12-09T23%3A00%3A00.000Z");
  });

  it("keeps the whole-day sentence when the URL names only days", () => {
    mocks.useQueryStates.mockReturnValue([
      { ...noQueryState, from: "2026-12-01", to: "2026-12-09" },
      vi.fn(),
    ]);

    const html = renderTable();

    // A day and a day's whole day are the same period, so the sentence a reader already knows stays.
    expect(visibleText(html)).toContain(
      "Period: 2026-12-01 00:00 UTC to 2026-12-09 23:59 UTC, both days included.",
    );
    expect(html).toContain('value="00:00"');
    expect(html).toContain('value="23:59"');
  });
});

describe("audit ID-JAG definition", () => {
  it("defines the acronym in the legend entry that explains the subject column", () => {
    const definition =
      "An ID-JAG is the short-lived signed grant Weldall gives a desktop client so it can obtain access to one downstream service, and one row means one client received one.";
    mocks.useQuery.mockReturnValue({
      data: {
        items: [auditEvent({ eventType: "id_jag.issued", subjectType: "id_jag" })],
        total: 1,
      },
      error: null,
      isPending: false,
    });

    const html = renderTable();

    // One sentence, printed once, where the column it belongs to is explained.
    expect(html.split(definition)).toHaveLength(2);
    expect(visibleText(html)).toContain(
      `Subject names the object the event is about. ${definition}`,
    );
  });

  it("leaves the legend alone on a page with no ID-JAG row", () => {
    const html = renderTable();

    expect(html).not.toContain("An ID-JAG is the short-lived signed grant");
    expect(visibleText(html)).toContain("Subject names the object the event is about.");
  });
});

describe("audit coverage copy", () => {
  it("points at the event type list the page prints instead of at the server source", () => {
    const html = renderToStaticMarkup(<AuditPage />);

    expect(html).toContain('href="#audit-event-types"');
    expect(html).toContain('id="audit-event-types"');
    expect(visibleText(html)).toContain(
      "so a row can be matched against the event type list below.",
    );
    expect(visibleText(html)).not.toContain("server source");
  });
});

describe("audit subject filter", () => {
  /** The module the route calls, with the table's own mock of the read left aside. */
  async function realListAuditEvents() {
    const { listAuditEvents } = await vi.importActual<typeof import("../src/server/audit/service")>(
      "../src/server/audit/service",
    );
    return listAuditEvents;
  }

  async function subjectOr(subject: string): Promise<unknown[]> {
    const listAuditEvents = await realListAuditEvents();
    await listAuditEvents({ page: 1, pageSize: 20, sort: "occurredAt.desc", subject });
    const where = mocks.findMany.mock.calls[0]?.[0]?.where as { AND: Array<{ OR: unknown[] }> };
    return where.AND[0]?.OR ?? [];
  }

  it("searches every field a subject label is read from", async () => {
    const or = await subjectOr("downstream-resource-expenses");

    // The name on screen is stored in one of these fields, so the search reads them all and a
    // search for the name a row prints finds that row.
    for (const path of [
      ["slug"],
      ["after", "key"],
      ["before", "key"],
      ["normalizedEmail"],
      ["providerKey"],
      ["groupId"],
      ["clientId"],
      ["targetClientId"],
      ["resource"],
      ["audience"],
      ["workspaceName"],
      ["name"],
      ["connectionKey"],
      ["connectorKey"],
      ["accountId"],
    ]) {
      expect(or, path.join(".")).toContainEqual({
        metadata: { path, string_contains: "downstream-resource-expenses" },
      });
    }
  });

  it("finds a row by the noun its label prints when it names no object", async () => {
    const or = await subjectOr("Login provider");

    expect(or).toContainEqual({ subjectType: "login-provider" });
  });
});
