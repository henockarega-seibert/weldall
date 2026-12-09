import { readFileSync } from "node:fs";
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
  loginProviderCount: vi.fn(),
  groupProviderCount: vi.fn(),
  groupScopeAssignmentCount: vi.fn(),
  emailScopeAssignmentCount: vi.fn(),
}));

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
vi.mock("@weldall/db", () => ({
  db: {
    loginProvider: { count: dbMocks.loginProviderCount },
    groupProvider: { count: dbMocks.groupProviderCount },
    groupScopeAssignment: { count: dbMocks.groupScopeAssignmentCount },
    emailScopeAssignment: { count: dbMocks.emailScopeAssignmentCount },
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

import AdminIndex, * as adminPage from "../src/app/admin/page";
import { AdminOverview } from "../src/app/admin/admin-overview";
import GroupAssignmentsRoute from "../src/app/admin/group-assignments/page";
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

/**
 * The page loads the four volume counts and hands them to the overview, which resolves its own
 * read-only access counts. Rendering the page element alone would leave that async child pending,
 * so the test awaits the overview with the props the page built.
 */
async function render() {
  const page = await AdminIndex();
  return renderToStaticMarkup(await AdminOverview(page.props));
}

beforeEach(() => {
  pageMocks.listUsers.mockReset().mockResolvedValue({ items: [], total: 12 });
  pageMocks.listResources.mockReset().mockResolvedValue({ items: [], total: 3 });
  pageMocks.listMachineClients
    .mockReset()
    .mockResolvedValue([{ id: "machine-1" }, { id: "machine-2" }]);
  pageMocks.listConnections.mockReset().mockResolvedValue([{ id: "connection-1" }]);
  pageMocks.listAuditEvents.mockReset().mockResolvedValue({ items: [auditEvent(1)], total: 1 });
  dbMocks.loginProviderCount.mockReset().mockResolvedValue(1);
  dbMocks.groupProviderCount.mockReset().mockResolvedValue(2);
  dbMocks.groupScopeAssignmentCount.mockReset().mockResolvedValue(3);
  dbMocks.emailScopeAssignmentCount.mockReset().mockResolvedValue(4);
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

    for (const [label, href, state] of [
      ["Login providers", "/admin/login-providers", "1 configured"],
      ["Group providers", "/admin/group-providers", "2 configured"],
      ["Group assignments", "/admin/group-assignments", "3 configured"],
      ["Scope assignments", "/admin/assignments", "4 configured"],
    ] as const) {
      expect(html).toContain(`href="${href}"`);
      expect(html).toContain(`aria-label="${label}, ${state}"`);
      expect(html).toContain(`>${label}<`);
      expect(html).toContain(`>${state}<`);
    }
    expect(html).toContain(">Access chain<");
  });

  it("says an access object is not configured instead of counting zero", async () => {
    dbMocks.loginProviderCount.mockResolvedValue(0);
    dbMocks.groupScopeAssignmentCount.mockResolvedValue(0);

    const html = await render();

    expect(html).toContain('aria-label="Login providers, Not configured"');
    expect(html).toContain('aria-label="Group assignments, Not configured"');
    expect(html).not.toContain("0 configured");
  });

  it("counts scope assignments the same way the scope assignments list does", async () => {
    await render();

    expect(dbMocks.emailScopeAssignmentCount).toHaveBeenCalledWith({
      where: { grants: { some: {} } },
    });
  });

  it("reads each volume list and each access count once, and nothing else", async () => {
    await render();

    for (const list of Object.values(pageMocks)) expect(list).toHaveBeenCalledTimes(1);
    for (const count of Object.values(dbMocks)) expect(count).toHaveBeenCalledTimes(1);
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

  it("adds no server action, route handler or other page export of its own", () => {
    const source = readFileSync(
      new URL("../src/app/admin/admin-overview.tsx", import.meta.url),
      "utf8",
    );

    expect(Object.keys(adminPage).sort()).toEqual(["default", "metadata"]);
    expect(source).not.toContain('"use server"');
  });
});

describe("login providers access statement", () => {
  it("states that a provider asserts identity and grants no Weldall permissions", () => {
    const html = renderToStaticMarkup(<LoginProvidersRoute />);

    expect(html).toContain("A provider asserts identity and grants no Weldall permissions.");
    expect(html).toContain('href="/admin/assignments"');
    expect(html).toContain('href="/admin/group-assignments"');
    expect(html).toContain("Login providers table");
  });
});

describe("group assignments access gate", () => {
  it("disables Create group assignment with a stated reason and a link until a provider exists", async () => {
    dbMocks.groupProviderCount.mockResolvedValue(0);

    const html = renderToStaticMarkup(await GroupAssignmentsRoute());

    expect(html).toContain("Create group assignment");
    expect(html).toMatch(/disabled/i);
    expect(html).toContain("a group provider has to exist first");
    expect(html).toContain('href="/admin/group-providers"');
    expect(html).toContain("Add a group provider");
    expect(html).not.toContain("Group assignments table");
  });

  it("offers the group assignments list once a group provider exists", async () => {
    const html = renderToStaticMarkup(await GroupAssignmentsRoute());

    expect(html).toContain("Group assignments table");
    expect(html).not.toContain("a group provider has to exist first");
  });
});
