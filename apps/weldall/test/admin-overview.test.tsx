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

import AdminIndex, * as adminPage from "../src/app/admin/page";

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

function render() {
  return AdminIndex().then((page) => renderToStaticMarkup(page));
}

beforeEach(() => {
  pageMocks.listUsers.mockReset().mockResolvedValue({ items: [], total: 12 });
  pageMocks.listResources.mockReset().mockResolvedValue({ items: [], total: 3 });
  pageMocks.listMachineClients
    .mockReset()
    .mockResolvedValue([{ id: "machine-1" }, { id: "machine-2" }]);
  pageMocks.listConnections.mockReset().mockResolvedValue([{ id: "connection-1" }]);
  pageMocks.listAuditEvents.mockReset().mockResolvedValue({ items: [auditEvent(1)], total: 1 });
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
    expect(html.match(/<li>/g)).toHaveLength(5);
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

  it("adds no query beyond the five list calls the page already loads", async () => {
    await render();

    for (const list of Object.values(pageMocks)) expect(list).toHaveBeenCalledTimes(1);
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
