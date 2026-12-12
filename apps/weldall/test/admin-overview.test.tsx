import { readFileSync } from "node:fs";
import { Badge } from "@astryxdesign/core/Badge";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditEventDto, AuditEventType } from "../src/lib/audit";
import { auditEventRowName, formatAuditTimestamp } from "../src/lib/audit-event-labels";

const pageMocks = vi.hoisted(() => ({
  listUsers: vi.fn(),
  listResources: vi.fn(),
  listMachineClients: vi.fn(),
  listConnections: vi.fn(),
  listAuditEvents: vi.fn(),
}));

const dbMocks = vi.hoisted(() => ({
  loginProviders: vi.fn(),
  groupProviders: vi.fn(),
  groupAssignments: vi.fn(),
  scopeAssignments: vi.fn(),
  groupProviderCount: vi.fn(),
}));

const providersMocks = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock("../src/server/admin/service", () => ({
  listUsers: pageMocks.listUsers,
  listResources: pageMocks.listResources,
}));
vi.mock("../src/server/machines/service", () => ({
  listMachineClients: pageMocks.listMachineClients,
}));
vi.mock("../src/server/connectors/core/connections", () => ({
  listConnections: pageMocks.listConnections,
}));
vi.mock("../src/server/audit/service", () => ({
  listAuditEvents: pageMocks.listAuditEvents,
}));
// The login providers page reads a session and its provider list at render time; the env-bound
// auth module throws on import without the deployment secrets, so both stand in here.
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({
  auth: { api: { getSession: async () => ({ user: { id: "admin-1" } }) } },
}));
vi.mock("@/server/admin/login-providers", () => ({
  listLoginProviders: async () => [],
}));
vi.mock("@weldall/db", () => ({
  db: {
    loginProvider: { findMany: dbMocks.loginProviders },
    groupProvider: { findMany: dbMocks.groupProviders, count: dbMocks.groupProviderCount },
    groupScopeAssignment: { findMany: dbMocks.groupAssignments },
    emailScopeAssignment: { findMany: dbMocks.scopeAssignments },
  },
}));
// The group assignments table is a client page with its own query client; the gate is what this
// file checks, so the list stands in as a marker.
vi.mock("../src/app/admin/group-assignments/group-assignments-page", () => ({
  GroupAssignmentsPage: () => <p>Group assignments table</p>,
}));
vi.mock("../src/app/admin/login-providers/providers-page", () => ({
  LoginProvidersPage: () => <p>Login providers table</p>,
}));
// The group providers table is a client page, so its hooks are stubbed to render the empty state.
vi.mock("@tanstack/react-query", () => ({
  useQuery: providersMocks.list,
  useMutation: () => ({ mutate: vi.fn(), isPending: false, reset: vi.fn(), error: null }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/trpc/react", () => {
  const queryOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        groupProviders: { list: { queryOptions }, delete: { mutationOptions: () => ({}) } },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: () => [{ q: "", page: 1, sort: [] }, vi.fn()],
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

import AdminIndex, * as adminPage from "../src/app/admin/page";
import GroupAssignmentsRoute from "../src/app/admin/group-assignments/page";
import { GroupProvidersPage } from "../src/app/admin/group-providers/providers-page";
import LoginProvidersRoute from "../src/app/admin/login-providers/page";

const eventTypes: AuditEventType[] = [
  "login.installation.completed",
  "connector.request",
  "id_jag.issued",
  "machine_client.created",
  "skill.created",
  "skill.updated",
  "skill.deleted",
];

function auditEvent(index: number): AuditEventDto {
  return {
    id: `event-${index}`,
    schemaVersion: 1,
    eventType: eventTypes[index - 1] ?? "skill.deleted",
    occurredAt: `2026-06-0${index}T00:00:00.000Z`,
    actorType: "user",
    actorId: "admin-user",
    actorEmail: "admin@example.com",
    clientId: null,
    requestId: `request-${index}`,
    correlationId: null,
    outcome: "success",
    reasonCode: null,
    subjectType: null,
    subjectId: null,
    metadata: {},
  };
}

/** A login provider that can serve a sign-in: switched on, validated, with a secret and a production issuer. */
function provider(overrides: Record<string, unknown> = {}) {
  return {
    name: "Weldall identity",
    enabled: true,
    encryptedClientSecret: "sealed",
    validatedAt: new Date("2026-01-01T00:00:00.000Z"),
    issuer: "https://identity.seibert.example",
    allowedEmailDomains: [],
    ...overrides,
  };
}

/** The local development identity provider the fixture seed installs. */
const fixtureProvider = () =>
  provider({ name: "Development fixture", issuer: "https://identity.seibert.localdev" });

const enabledRows = (count: number) => Array.from({ length: count }, () => ({ enabled: true }));

const groupAssignmentRows = (count: number, providerEnabled = true) =>
  Array.from({ length: count }, () => ({ provider: { enabled: providerEnabled } }));

const addresses = (count: number, domain = "seibert.example") =>
  Array.from({ length: count }, (_, index) => ({ normalizedEmail: `person${index}@${domain}` }));

const fixtureAddresses = (count: number) => addresses(count, "example.com");

/** The page awaits every read before it renders, so the element itself is the whole page. */
async function render() {
  return renderToStaticMarkup(await AdminIndex());
}

beforeEach(() => {
  pageMocks.listUsers.mockReset().mockResolvedValue({ items: [], total: 12 });
  pageMocks.listResources.mockReset().mockResolvedValue({ items: [], total: 3 });
  pageMocks.listMachineClients
    .mockReset()
    .mockResolvedValue([{ id: "machine-1" }, { id: "machine-2" }]);
  pageMocks.listConnections.mockReset().mockResolvedValue([{ id: "connection-1" }]);
  pageMocks.listAuditEvents.mockReset().mockResolvedValue({ items: [auditEvent(1)], total: 1 });
  dbMocks.loginProviders.mockReset().mockResolvedValue([provider()]);
  dbMocks.groupProviders.mockReset().mockResolvedValue(enabledRows(2));
  dbMocks.groupAssignments.mockReset().mockResolvedValue(groupAssignmentRows(3));
  dbMocks.scopeAssignments.mockReset().mockResolvedValue(addresses(4));
  dbMocks.groupProviderCount.mockReset().mockResolvedValue(2);
});

describe("admin overview", () => {
  it("renders an overview instead of redirecting away from /admin", async () => {
    const source = readFileSync(new URL("../src/app/admin/page.tsx", import.meta.url), "utf8");

    expect(source).not.toContain("redirect");
    expect(await render()).toMatch(/<h1[^>]*>Overview<\/h1>/);
  });

  it("counts users, resources, machine clients and connections from the list functions", async () => {
    const html = await render();

    expect(pageMocks.listUsers).toHaveBeenCalledWith({ page: 1, pageSize: 1 });
    expect(pageMocks.listResources).toHaveBeenCalledWith({ page: 1, pageSize: 1 });
    expect(pageMocks.listMachineClients).toHaveBeenCalled();
    expect(pageMocks.listConnections).toHaveBeenCalled();
    expect(html).toContain(">12<");
    expect(html).toContain(">3<");
    expect(html).toContain(">2<");
    expect(html).toContain(">1<");
  });

  it("links every count to its admin page", async () => {
    const html = await render();

    for (const [label, href] of [
      ["Users", "/admin/users"],
      ["Resources", "/admin/resources"],
      ["Machine clients", "/admin/machines"],
      ["Connections", "/admin/connections"],
    ] as const) {
      expect(html).toContain(`href="${href}"`);
      expect(html).toContain(label);
    }
  });

  it("names each count tile after its own label and number", async () => {
    const html = await render();

    for (const [label, count] of [
      ["Users", "12"],
      ["Resources", "3"],
      ["Machine clients", "2"],
      ["Connections", "1"],
    ] as const) {
      expect(html).toContain(`aria-label="${label}, ${count}"`);
      expect(html).toContain(`>${label}<`);
      expect(html).toContain(`>${count}<`);
    }
    expect(html).not.toContain(">Users12<");
  });

  it("keeps the lower-bound marker in the tile's name", async () => {
    pageMocks.listConnections.mockResolvedValue(Array.from({ length: 200 }, () => ({})));

    expect(await render()).toContain('aria-label="Connections, 200+"');
  });

  it("marks a connection count that reached the list limit as a lower bound", async () => {
    pageMocks.listConnections.mockResolvedValue(Array.from({ length: 200 }, () => ({})));

    expect(await render()).toContain(">200+<");
  });

  it("states the access chain, one line per access object", async () => {
    const html = await render();

    for (const [label, href, name, detail] of [
      [
        "Login providers",
        "/admin/login-providers",
        "Login providers, Done, 1 configured",
        "1 configured",
      ],
      [
        "Group providers",
        "/admin/group-providers",
        "Group providers, Done, 2 configured",
        "2 configured",
      ],
      [
        "Group assignments",
        "/admin/group-assignments",
        "Group assignments, Done, 3 configured",
        "3 configured",
      ],
      [
        "Scope assignments",
        "/admin/assignments",
        "Scope assignments, Done, 4 configured",
        "4 configured",
      ],
    ] as const) {
      expect(html).toContain(`href="${href}"`);
      expect(html).toContain(`aria-label="${name}"`);
      expect(html).toContain(`>${label}<`);
      expect(html).toContain(`>${detail}<`);
    }
    expect(html).toContain(">Access chain<");
  });

  it("states each chain step's state in words", async () => {
    dbMocks.loginProviders.mockResolvedValue([]);

    const html = await render();

    expect(html).toContain('aria-label="Login providers, Needs action, none configured"');
    expect(html).toContain('aria-label="Group providers, Done, 2 configured"');
    expect(html).toContain('aria-label="Group assignments, Done, 3 configured"');
    expect(html).toContain('aria-label="Scope assignments, Done, 4 configured"');
    expect(html).toContain(">Needs action<");
    expect(html).toContain(">Done<");
  });

  it("marks the group path optional and says email assignments cover the same job", async () => {
    dbMocks.groupProviders.mockResolvedValue([]);
    dbMocks.groupAssignments.mockResolvedValue([]);

    const html = await render();

    expect(html).toContain('aria-label="Group providers, Optional, none configured"');
    expect(html).toContain('aria-label="Group assignments, Optional, none configured"');
    expect(html).toContain(">Optional<");
    expect(html).toContain("The group path is optional.");
    expect(html).toContain("An email assignment grants the same scopes to a person by address");
  });

  it("says a step needs action instead of counting zero", async () => {
    dbMocks.loginProviders.mockResolvedValue([]);
    dbMocks.scopeAssignments.mockResolvedValue([]);

    const html = await render();

    expect(html).toContain('aria-label="Login providers, Needs action, none configured"');
    expect(html).toContain('aria-label="Scope assignments, Needs action, none configured"');
    expect(html).not.toContain("0 configured");
  });

  it("derives the verdict from the chain, naming what is unconfigured and what is a fixture", async () => {
    dbMocks.loginProviders.mockResolvedValue([fixtureProvider()]);
    dbMocks.groupProviders.mockResolvedValue([]);
    dbMocks.groupAssignments.mockResolvedValue([]);
    dbMocks.scopeAssignments.mockResolvedValue(fixtureAddresses(3));

    const html = await render();

    // The S19 state: nothing needs action, but nothing is production data either, and the sentence
    // names both instead of claiming the setup is finished above a chain of fixtures.
    expect(html).toContain(
      "No setup step is outstanding. Login providers: 1 fixture configured; Group providers: none configured; Group assignments: none configured; Scope assignments: 3 fixture addresses.",
    );
  });

  it("names the fixture count the chain reads", async () => {
    dbMocks.loginProviders.mockResolvedValue([fixtureProvider()]);

    for (const [count, detail] of [
      [1, "1 fixture address"],
      [3, "3 fixture addresses"],
    ] as const) {
      dbMocks.scopeAssignments.mockResolvedValue(fixtureAddresses(count));

      expect(await render()).toContain(`Scope assignments: ${detail}`);
    }
  });

  it("does not claim no step is outstanding while a step needs action", async () => {
    dbMocks.scopeAssignments.mockResolvedValue([]);

    const html = await render();

    expect(html).toContain("Setup is not finished: Scope assignments needs action.");
    expect(html).not.toContain("No setup step is outstanding.");
  });

  it("names every step that needs action, so the verdict and the chain agree", async () => {
    dbMocks.loginProviders.mockResolvedValue([]);
    dbMocks.scopeAssignments.mockResolvedValue([]);

    expect(await render()).toContain(
      "Setup is not finished: Login providers and Scope assignments need action.",
    );
  });

  it("cannot say setup is finished while a step could not be read", async () => {
    dbMocks.loginProviders.mockRejectedValue(new Error("the database is unreachable"));

    const html = await render();

    expect(html).toContain(
      "This overview cannot say whether setup is finished, because Login providers could not be read.",
    );
    expect(html).not.toContain("No setup step is outstanding.");
  });

  it("carries the production-provider warning onto the overview, naming the fixture", async () => {
    dbMocks.loginProviders.mockResolvedValue([fixtureProvider()]);

    const html = await render();

    expect(html).toContain("This deployment signs in through a test provider");
    expect(html).toContain(
      "Development fixture (https://identity.seibert.localdev) is a development fixture, not a production identity provider. Replace it with your own provider before a production deployment.",
    );
  });

  it("shows no provider warning when the deployment signs in through its own provider", async () => {
    const html = await render();

    expect(html).not.toContain("This deployment signs in through a test provider");
    expect(html).not.toContain("not a production identity provider");
  });

  it("counts a login provider only while it can serve a sign-in", async () => {
    dbMocks.loginProviders.mockResolvedValue([
      provider({ enabled: false }),
      provider({ encryptedClientSecret: null }),
      provider({ validatedAt: null }),
    ]);

    const html = await render();

    expect(html).toContain(
      'aria-label="Login providers, Needs action, 3 configured, none ready to sign in"',
    );
    expect(html).not.toContain("Login providers, Done");
  });

  it("counts a group assignment only while its provider is switched on", async () => {
    dbMocks.groupAssignments.mockResolvedValue(groupAssignmentRows(3, false));

    const html = await render();

    expect(html).toContain(
      'aria-label="Group assignments, Needs action, 3 configured, provider switched off"',
    );
    expect(html).not.toContain("Group assignments, Done");
  });

  it("counts scope assignments the same way the scope assignments list does", async () => {
    await render();

    expect(dbMocks.scopeAssignments).toHaveBeenCalledWith({
      where: { grants: { some: {} } },
      select: { normalizedEmail: true },
    });
  });

  it("reads each volume list and each access read once, and nothing else", async () => {
    await render();

    for (const list of Object.values(pageMocks)) expect(list).toHaveBeenCalledTimes(1);
    for (const read of [
      dbMocks.loginProviders,
      dbMocks.groupProviders,
      dbMocks.groupAssignments,
      dbMocks.scopeAssignments,
    ])
      expect(read).toHaveBeenCalledTimes(1);
    expect(dbMocks.groupProviderCount).not.toHaveBeenCalled();
  });

  it("lists at most five recent audit events, each linking to the audit log", async () => {
    pageMocks.listAuditEvents.mockResolvedValue({
      items: [1, 2, 3, 4, 5, 6, 7].map(auditEvent),
      total: 7,
    });

    const html = await render();

    expect(pageMocks.listAuditEvents).toHaveBeenCalledWith({
      page: 1,
      pageSize: 5,
      sort: "occurredAt.desc",
    });
    expect(html.match(/<li>(?:(?!<\/li>).)*<time /g)).toHaveLength(5);
    expect(html).toContain(">skill.created<");
    expect(html).not.toContain("skill.updated");
    expect(html).not.toContain("skill.deleted");
    expect(html.match(/href="\/admin\/audit"/g)).toHaveLength(6);
  });

  it("renders each recent event with its plain label, actor, outcome and time", async () => {
    const event = auditEvent(1);

    const html = await render();

    expect(event.eventType).toBe("login.installation.completed");
    expect(html).toContain(">First administrator installed<");
    expect(html).toContain(">admin@example.com<");
    expect(html).toContain(">success<");
    expect(html).toContain(`>${formatAuditTimestamp(event.occurredAt)}<`);
    expect(html).toMatch(new RegExp(`<time [^>]*datetime="${event.occurredAt}"`, "i"));
    expect(html).toContain(`aria-label="${auditEventRowName(event)}"`);
  });

  it("reads a recent event as name, actor, outcome and time in that order", async () => {
    const visible = (await render()).replace(/ aria-label="[^"]*"/g, "");

    const positions = [
      visible.indexOf("First administrator installed"),
      visible.indexOf("login.installation.completed"),
      visible.indexOf("admin@example.com"),
      visible.indexOf(">success<"),
      visible.indexOf("<time"),
    ];

    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it("falls back to the actor id when a recent event carries no email", async () => {
    pageMocks.listAuditEvents.mockResolvedValue({
      items: [{ ...auditEvent(1), actorEmail: null }],
      total: 1,
    });

    const html = await render();

    expect(html).toContain(">admin-user<");
    expect(html).not.toContain("admin@example.com");
  });

  it("says so when no audit events have been recorded", async () => {
    pageMocks.listAuditEvents.mockResolvedValue({ items: [], total: 0 });

    expect(await render()).toContain("No audit events have been recorded yet.");
  });

  it("marks fixture rows as test data on the chain, the same way /admin/users marks a row", async () => {
    dbMocks.loginProviders.mockResolvedValue([fixtureProvider()]);
    dbMocks.scopeAssignments.mockResolvedValue(fixtureAddresses(3));

    const html = await render();

    expect(html).toContain('aria-label="Login providers, Test, 1 fixture configured, test data"');
    expect(html).toContain('aria-label="Scope assignments, Test, 3 fixture addresses, test data"');
    expect(html).toContain(renderToStaticMarkup(<Badge label="Test data" variant="neutral" />));
    expect(html).toContain('aria-label="Group providers, Done, 2 configured"');
    expect(html).not.toContain("Login providers, Done");
  });

  it("states a step whose target fails to load as failed, and still reads the rest", async () => {
    dbMocks.loginProviders.mockRejectedValue(new Error("the database is unreachable"));

    const html = await render();

    expect(html).toContain('aria-label="Login providers, Failed, could not be read"');
    expect(html).toContain(">Failed<");
    expect(html).toContain('aria-label="Group providers, Done, 2 configured"');
    expect(html).toContain('aria-label="Group assignments, Done, 3 configured"');
    expect(html).toContain('aria-label="Scope assignments, Done, 4 configured"');
    expect(html).toContain('aria-label="Users, 12"');
  });

  it("adds no server action, route handler or other page export of its own", () => {
    const source = readFileSync(new URL("../src/app/admin/page.tsx", import.meta.url), "utf8");

    expect(Object.keys(adminPage).sort()).toEqual(["default", "metadata"]);
    expect(source).not.toContain('"use server"');
  });
});

describe("login providers access statement", () => {
  it("states that a provider asserts identity and grants no Weldall permissions", async () => {
    const html = renderToStaticMarkup(await LoginProvidersRoute());

    expect(html).toContain("A provider asserts identity and grants no Weldall permissions.");
    expect(html).toContain('href="/admin/assignments"');
    expect(html).toContain('href="/admin/group-assignments"');
    expect(html).toContain("Login providers table");
  });
});

describe("group assignments access gate", () => {
  it("states the prerequisite and links the fix until a provider exists", async () => {
    dbMocks.groupProviderCount.mockResolvedValue(0);

    const html = renderToStaticMarkup(await GroupAssignmentsRoute());

    expect(html).toContain("Group assignments need a group provider.");
    expect(html).toContain("a group provider has to exist first");
    expect(html).toContain("The group path is optional.");
    expect(html).toContain("An email assignment grants the same scopes to one person by address");
    expect(html).toContain('href="/admin/group-providers"');
    expect(html).toContain('href="/admin/assignments"');
    expect(html).toContain("Add a group provider");
    expect(html).toContain("Grant scopes by email instead");
    expect(html).not.toContain("Group assignments table");
  });

  it("offers the group assignments list once a group provider exists", async () => {
    const html = renderToStaticMarkup(await GroupAssignmentsRoute());

    expect(html).toContain("Group assignments table");
    expect(html).not.toContain("a group provider has to exist first");
  });
});

describe("group providers empty state", () => {
  it("names the absence, its cause and the one action", () => {
    providersMocks.list.mockReturnValue({ data: [], isPending: false, error: null });

    const html = renderToStaticMarkup(<GroupProvidersPage />);

    expect(html).toContain("Group providers come first.");
    expect(html).toContain(
      "Add the provider that reads groups from the directory, then create a group assignment for each group it should grant.",
    );
    expect(html).toContain("Create a group assignment");
  });
});
