import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditEventType } from "../src/lib/audit";

const overview = vi.hoisted(() => ({
  listUsers: vi.fn(),
  listResources: vi.fn(),
  listMachineClients: vi.fn(),
  listConnections: vi.fn(),
  listAuditEvents: vi.fn(),
  loginProviders: vi.fn(),
  groupProviders: vi.fn(),
  groupAssignments: vi.fn(),
  scopeAssignments: vi.fn(),
}));

const scopes = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));

vi.mock("../src/server/admin/service", () => ({
  listUsers: overview.listUsers,
  listResources: overview.listResources,
}));
vi.mock("../src/server/machines/service", () => ({
  listMachineClients: overview.listMachineClients,
}));
vi.mock("../src/server/connectors/core/connections", () => ({
  listConnections: overview.listConnections,
}));
vi.mock("../src/server/audit/service", () => ({ listAuditEvents: overview.listAuditEvents }));
vi.mock("@weldall/db", () => ({
  db: {
    loginProvider: { findMany: overview.loginProviders },
    groupProvider: { findMany: overview.groupProviders },
    groupScopeAssignment: { findMany: overview.groupAssignments },
    emailScopeAssignment: { findMany: overview.scopeAssignments },
  },
}));
vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      scopes: {
        list: { queryOptions: (input: unknown) => ({ input }) },
        create: { mutationOptions: () => ({}) },
        update: { mutationOptions: () => ({}) },
        delete: { mutationOptions: () => ({}) },
      },
    },
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: { items: scopes.rows, total: scopes.rows.length },
    error: null,
    isPending: false,
  }),
  useMutation: () => ({
    isPending: false,
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    reset: vi.fn(),
  }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: (fallback: unknown) => fallback }),
  parseAsInteger: { withDefault: (fallback: number) => fallback },
  parseAsString: { withDefault: (fallback: string) => fallback },
  useQueryStates: () => [{ page: 1, q: "", sort: [{ desc: false, id: "key" }] }, vi.fn()],
}));
vi.mock("@astryxdesign/core/AlertDialog", () => ({ AlertDialog: () => null }));
vi.mock("@astryxdesign/core/Button", () => ({
  // The label names the action a row offers; the variant says how loud it is.
  Button: (props: { label: string; variant?: string }) => (
    <button data-label={props.label} data-variant={props.variant} type="button">
      {props.label}
    </button>
  ),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import AdminIndex from "../src/app/admin/page";
import { deleteScopeDescription, ScopesTable } from "../src/app/admin/scopes/scopes-table";

const newestEvents = [
  { eventType: "skill.created", subjectLabel: "Skill registry" },
  { eventType: "connector.request", subjectLabel: "Atlassian MCP" },
  { eventType: "id_jag.issued", subjectLabel: "weldall:mcp" },
  { eventType: "machine_client.created", subjectLabel: "ci-runner" },
  // An event that names no object is filtered by its actor, so the link says which filter it opens.
  { eventType: "login.installation.completed", subjectLabel: null },
].map(({ eventType, subjectLabel }, index) => ({
  id: `event-${index + 1}`,
  schemaVersion: 1,
  eventType: eventType as AuditEventType,
  occurredAt: `2026-06-0${index + 1}T00:00:00.000Z`,
  actorType: "user",
  actorId: "admin-user",
  actorEmail: "admin@example.com",
  clientId: null,
  requestId: `request-${index + 1}`,
  correlationId: null,
  outcome: "success",
  reasonCode: null,
  subjectType: null,
  subjectId: null,
  metadata: {},
  subjectLabel,
}));

const systemScope = {
  assignmentCount: 0,
  createdAt: "2026-12-08T20:00:00.000Z",
  description: "Check user scopes supported by an allowed downstream resource.",
  id: "scope-system",
  isSystem: true,
  key: "weldall:subject-scopes-check",
  management: { type: "manual" },
  updatedAt: "2026-12-08T20:59:00.000Z",
  version: 1,
};
const appScope = {
  ...systemScope,
  assignmentCount: 3,
  description: "Approve contract changes.",
  id: "scope-app",
  isSystem: false,
  key: "contracts:approve",
  version: 7,
};

async function renderOverview() {
  return renderToStaticMarkup(await AdminIndex());
}

beforeEach(() => {
  overview.listUsers.mockReset().mockResolvedValue({ items: [], total: 0 });
  overview.listResources.mockReset().mockResolvedValue({ items: [], total: 0 });
  overview.listMachineClients.mockReset().mockResolvedValue([]);
  overview.listConnections.mockReset().mockResolvedValue([]);
  overview.listAuditEvents.mockReset().mockResolvedValue({ items: [], total: 0 });
  overview.loginProviders.mockReset().mockResolvedValue([]);
  overview.groupProviders.mockReset().mockResolvedValue([]);
  overview.groupAssignments.mockReset().mockResolvedValue([]);
  overview.scopeAssignments.mockReset().mockResolvedValue([]);
  scopes.rows = [];
});

describe("overview recent audit events", () => {
  it("prints the window the recent list covers", async () => {
    overview.listAuditEvents.mockResolvedValue({ items: newestEvents, total: 42 });

    const html = await renderOverview();

    expect(overview.listAuditEvents).toHaveBeenCalledWith({
      page: 1,
      pageSize: 5,
      sort: "occurredAt.desc",
    });
    expect(html).toContain("The newest five events, with no date limit.");
  });

  it("names each filtered log link after the object it opens", async () => {
    overview.listAuditEvents.mockResolvedValue({ items: newestEvents, total: 42 });

    const html = await renderOverview();

    for (const object of [
      "Skill registry",
      "Atlassian MCP",
      "weldall:mcp",
      "ci-runner",
      // A row without a subject filters by its actor, so the link names that filter.
      "events by admin@example.com",
    ]) {
      expect(html).toContain(`>Filtered log: ${object}<`);
    }
    expect(html.match(/>Filtered log: /g)).toHaveLength(5);
    // The old copy named no object, so the five links were indistinguishable on screen.
    expect(html).not.toMatch(/>Filtered log</);
  });
});

describe("overview copy", () => {
  it("names the installation instead of the bare word deployment", async () => {
    const html = await renderOverview();

    expect(html).toContain("What this Weldall installation holds and what changed recently.");
    expect(html).not.toContain("What this deployment holds");
  });

  it("names both assignment pages where it explains what the two lists grant", async () => {
    const html = await renderOverview();

    expect(html).toContain(
      "Group assignments grant scopes to a directory group, and scope assignments grant them to a person.",
    );
    expect(html).not.toContain("the two assignment lists grant scopes");
  });

  it("links the Statistics page from the sentence that names its scope", async () => {
    const html = await renderOverview();

    expect(html).toContain("which needs weldall:statistics; that scope opens");
    expect(html).toContain('href="/statistics"');
    expect(html.match(/>Statistics</g)).toHaveLength(1);
  });

  it("labels the actor on every recent event and links the log's explanation", async () => {
    overview.listAuditEvents.mockResolvedValue({ items: newestEvents, total: 5 });

    const html = await renderOverview();

    expect(html.match(/by <span>admin@example\.com<\/span>/g)).toHaveLength(5);
    // The heading opens the audit page's own statement of what the log records.
    expect(html).toContain('href="/admin/audit#audit-coverage-title"');
  });
});

describe("scopes table copy", () => {
  it("defines the Application and System scope types in one line above the table", () => {
    const html = renderToStaticMarkup(<ScopesTable />);

    expect(html).toContain(
      "Application scopes are created here and can be edited or deleted. System scopes ship with Weldall and cannot be changed.",
    );
  });

  it("rewrites the system scope description in plain words", () => {
    scopes.rows = [systemScope];

    const html = renderToStaticMarkup(<ScopesTable />);

    expect(html).toContain(
      "Check the scopes a person holds on behalf of a downstream resource that is allowed to ask.",
    );
    expect(html).not.toContain("supported by an allowed downstream resource");
  });

  it("leaves an application scope's own description as written", () => {
    scopes.rows = [appScope];

    expect(renderToStaticMarkup(<ScopesTable />)).toContain("Approve contract changes.");
  });

  it("says Not editable in a system scope's action cell instead of leaving it empty", () => {
    scopes.rows = [systemScope, appScope];

    const html = renderToStaticMarkup(<ScopesTable />);

    expect(html.match(/>Not editable</g)).toHaveLength(1);
    expect(html).toContain('data-label="Delete contracts:approve"');
    expect(html).not.toContain("Delete weldall:subject-scopes-check");
  });

  it("offers the row's Delete action in the destructive variant", () => {
    scopes.rows = [systemScope, appScope];

    const html = renderToStaticMarkup(<ScopesTable />);

    expect(html).toContain('data-label="Delete contracts:approve" data-variant="destructive"');
  });
});

describe("delete scope confirmation", () => {
  it("states the assignments the delete takes away", () => {
    expect(deleteScopeDescription({ assignmentCount: 3, key: "contracts:approve" })).toBe(
      "Delete contracts:approve? This atomically removes it from 3 assignments. This cannot be undone.",
    );
    expect(deleteScopeDescription({ assignmentCount: 1, key: "contracts:approve" })).toContain(
      "from 1 assignment.",
    );
  });

  it("claims no assignment when none holds the scope", () => {
    expect(deleteScopeDescription({ assignmentCount: 0, key: "contracts:approve" })).toBe(
      "Delete contracts:approve? No assignment holds it. This cannot be undone.",
    );
  });
});
