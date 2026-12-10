import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

const marker = `subject-filter-${randomUUID()}`;

describe("audit subject filter", () => {
  afterAll(async () => {
    const { db } = await import("@weldall/db");
    await db.auditEvent.deleteMany({ where: { actorEmail: { startsWith: marker } } });
  });

  it("finds a subject that exists only beyond the first page", async () => {
    const { db } = await import("@weldall/db");
    const { listAuditEvents } = await import("../src/server/audit/service.js");

    const now = Date.now();
    await db.auditEvent.createMany({
      data: Array.from({ length: 200 }, (_, index) => ({
        actorEmail: `${marker}-bulk-${index}@example.com`,
        actorId: `${marker}-bulk-${index}`,
        actorType: "user" as const,
        eventType: "cli_settings.updated" as const,
        metadata: { changed: ["appendix"] },
        occurredAt: new Date(now - index * 1000),
        outcome: "success" as const,
        requestId: `${marker}-${index}`,
      })),
    });
    await db.auditEvent.create({
      data: {
        actorEmail: `${marker}-needle@example.com`,
        actorId: `${marker}-needle`,
        actorType: "user",
        eventType: "cli_settings.updated",
        metadata: { changed: ["appendix"] },
        occurredAt: new Date(now - 500_000),
        outcome: "success",
        requestId: `${marker}-needle`,
      },
    });

    const filtered = await listAuditEvents({
      page: 1,
      pageSize: 200,
      subject: `${marker}-needle`,
      sort: "occurredAt.desc",
    });

    expect(filtered.total).toBe(1);
    expect(filtered.items[0]?.actorEmail).toBe(`${marker}-needle@example.com`);
  });
});
