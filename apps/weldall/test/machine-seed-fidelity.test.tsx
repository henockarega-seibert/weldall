import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEVELOPMENT_MACHINE_KID,
  seedDevelopmentUsageEvents,
} from "../../../packages/db/prisma/seed.dev-users";

const mocks = vi.hoisted(() => ({
  machine: undefined as MachineClientDto | undefined,
  tokenEvents: [] as Array<{ occurredAt: string; metadata: unknown }>,
  auditRows: [] as AuditEventRecord[],
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  notFound: vi.fn(),
  usePathname: () => "/admin/machines/machine-1",
  useRouter: () => ({ push: vi.fn() }),
}));
// The audit service reads its rows from the database; this file seeds a stub instead.
vi.mock("@weldall/db", () => ({
  Prisma: {},
  db: { auditEvent: { create: vi.fn(), findMany: async () => [] } },
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children?: ReactNode }) => <>{children}</>,
  HerocrumbsTitle: ({ title }: { title: string }) => <span data-herocrumb-title={title} />,
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey?: unknown[] }) => {
    switch (options.queryKey?.[0]) {
      case "machine":
        return { data: mocks.machine, error: null, isPending: !mocks.machine };
      case "machine-token-events":
        return { data: { items: mocks.tokenEvents, total: mocks.tokenEvents.length }, error: null };
      case "access-options":
        return { data: { resources: [], scopes: [] }, error: null, isPending: false };
      default:
        return { data: { items: mocks.auditRows, total: mocks.auditRows.length }, error: null };
    }
  },
  useMutation: () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn(), reset: vi.fn() }),
  useQueryClient: () => ({
    fetchQuery: vi.fn(),
    invalidateQueries: vi.fn(),
    setQueryData: vi.fn(),
  }),
}));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: () => ({}) }),
  parseAsInteger: { withDefault: () => ({}) },
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: () => [
    {
      from: "",
      to: "",
      eventType: "",
      outcome: "",
      actorEmail: "",
      subject: "",
      page: 1,
      sort: [{ id: "occurredAt", desc: true }],
    },
    vi.fn(),
  ],
}));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      auditEvents: { list: { queryOptions: () => ({ queryKey: ["audit-events"] }) } },
      machineClients: {
        list: { queryFilter: () => ({}), queryOptions: () => ({ queryKey: ["machines"] }) },
        get: { queryKey: () => [], queryOptions: () => ({ queryKey: ["machine"] }) },
        accessOptions: { queryOptions: () => ({ queryKey: ["access-options"] }) },
        create: { mutationOptions: () => ({}) },
        update: { mutationOptions: () => ({}) },
        registerKey: { mutationOptions: () => ({}) },
        revokeKey: { mutationOptions: () => ({}) },
        replaceAccess: { mutationOptions: () => ({}) },
      },
    },
  }),
}));

import { AuditEventsTable } from "../src/app/admin/audit/audit-events-table";
import { MachineDetail, machineTokenEndpoint } from "../src/app/admin/machines/machine-detail";
import { auditSubjectLabel, type AuditEventRecord } from "../src/server/audit/service";
import type { MachineClientDto } from "../src/server/machines/service";

// The seed honours the dev stack's kid override, so the expectation resolves it the same way.
const machineKid = process.env.DEV_M2M_SIGNING_KID ?? DEVELOPMENT_MACHINE_KID;
const resource = {
  key: "expenses",
  resourceIdentifier: "https://expenses.example/api",
  authorizationServer: "https://auth.example",
  downstreamClientId: "expenses-api",
  scopes: [{ scope: { key: "expenses:read" } }],
};

type SeededEvent = {
  id: string;
  eventType: string;
  occurredAt: Date;
  actorType: string;
  actorId: string;
  actorEmail?: string | null;
  clientId?: string | null;
  requestId: string;
  subjectType: string;
  subjectId: string;
  metadata: unknown;
};

/**
 * A Prisma stand-in holding the calls the usage seed makes. `keyCreatedAt` is the registered key
 * row seed.dev.ts writes after the usage seed, or null on a database that has not seen it yet.
 */
function stubDatabase(events: SeededEvent[], keyCreatedAt: Date | null) {
  return {
    auditEvent: {
      createMany: async (input: { data: SeededEvent[] }) => {
        events.push(...input.data);
        return { count: input.data.length };
      },
      deleteMany: async () => ({ count: 0 }),
    },
    downstreamResource: { findMany: async () => [resource] },
    machineClientKey: {
      findFirst: async () => (keyCreatedAt ? { createdAt: keyCreatedAt } : null),
    },
  } as unknown as Parameters<typeof seedDevelopmentUsageEvents>[0];
}

async function seed(keyCreatedAt: Date | null): Promise<SeededEvent[]> {
  const events: SeededEvent[] = [];
  await seedDevelopmentUsageEvents(stubDatabase(events, keyCreatedAt));
  return events;
}

const machineEvents = (events: SeededEvent[]) =>
  events.filter((event) => event.eventType === "machine_token.issued");

/** The row the audit page renders for a seeded event, labelled the way the service labels it. */
function auditRow(event: SeededEvent): AuditEventRecord {
  return {
    id: event.id,
    schemaVersion: 1,
    eventType: event.eventType as AuditEventRecord["eventType"],
    occurredAt: event.occurredAt.toISOString(),
    actorType: event.actorType as AuditEventRecord["actorType"],
    actorId: event.actorId,
    actorEmail: event.actorEmail ?? null,
    clientId: event.clientId ?? null,
    requestId: event.requestId,
    correlationId: null,
    outcome: "success",
    reasonCode: null,
    subjectType: event.subjectType,
    subjectId: event.subjectId,
    metadata: event.metadata,
    subjectLabel: auditSubjectLabel({
      subjectType: event.subjectType,
      subjectId: event.subjectId,
      metadata: event.metadata,
    }),
  };
}

function renderTable(rows: AuditEventRecord[]): string {
  mocks.auditRows = rows;
  return renderToStaticMarkup(<AuditEventsTable />);
}

/**
 * The subject is the last column, so its cell is the last one of its row. The header row comes
 * first, and a page whose rows are all routine token rows adds a notice row after the data rows.
 */
function subjectCell(html: string, rowIndex = 0): string {
  const row = html.split("</tr>").slice(1)[rowIndex] ?? "";
  return row.split("<td").at(-1) ?? "";
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const publicJwk = {
  crv: "P-256",
  kty: "EC",
  x: "f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU",
  y: "x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0",
} as const;

const keyCreatedAt = "2026-01-05T09:00:00.000Z";

function machineFixture(): MachineClientDto {
  return {
    id: "machine-1",
    clientId: "dev-expenses-reader",
    name: "Development expenses reader",
    enabled: true,
    deactivatedAt: null,
    version: 1,
    createdAt: keyCreatedAt,
    updatedAt: keyCreatedAt,
    management: { type: "manual" },
    keys: [
      {
        id: "key-1",
        kid: machineKid,
        publicJwk,
        thumbprint: "JCEYCAgICQoLCg0ODxAREhMUFRYXGBkaGxwdHh8",
        revokedAt: null,
        createdAt: keyCreatedAt,
      },
    ],
    access: {
      resourceIds: ["resource-1"],
      resources: [
        {
          id: "resource-1",
          key: "expenses",
          name: "Expenses API",
          resourceIdentifier: resource.resourceIdentifier,
        },
      ],
      scopeIds: ["scope-1"],
      scopeKeys: ["expenses:read"],
    },
  };
}

function renderDetail(): string {
  mocks.machine = machineFixture();
  return renderToStaticMarkup(<MachineDetail machineId="machine-1" />);
}

/** The last-used cell of the key row, which follows Key ID, Status and Created. */
function lastUsedCell(html: string): string {
  const row = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map(([, content]) => content)
    .find((content) => content.includes(machineKid));
  if (!row) throw new Error("The key row did not render.");
  return [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)][3]?.[1] ?? "";
}

beforeEach(() => {
  mocks.machine = undefined;
  mocks.tokenEvents = [];
  mocks.auditRows = [];
});

describe("seeded machine token history", () => {
  it("writes no token event before the key that signed it existed", async () => {
    const createdAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const events = machineEvents(await seed(createdAt));
    const registered = events.filter((event) => event.clientId === "dev-expenses-reader");

    expect(registered.length).toBeGreaterThan(0);
    for (const event of registered) {
      expect(event.occurredAt.getTime(), event.id).toBeGreaterThanOrEqual(createdAt.getTime());
    }
    // No seeded event claims a time that has not happened yet.
    for (const event of events) {
      expect(event.occurredAt.getTime(), event.id).toBeLessThanOrEqual(Date.now());
    }
  });

  it("writes no token event for a machine whose key row is not there yet", async () => {
    const events = machineEvents(await seed(null));

    // The registered machine's key is written after this seed runs, so its history starts empty.
    expect(events.some((event) => event.clientId === "dev-expenses-reader")).toBe(false);
    // The clients without an inventory row keep their history, so the audit page still has rows.
    expect(events.some((event) => event.clientId === "dev-invoice-sync")).toBe(true);
  });

  it("spreads the registered machine's requests over the key's lifetime, newest last", async () => {
    const createdAt = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    const events = machineEvents(await seed(createdAt)).filter(
      (event) => event.clientId === "dev-expenses-reader",
    );
    const times = events.map((event) => event.occurredAt.getTime());

    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(new Set(times).size).toBe(times.length);
    expect(times.at(-1)).toBeLessThanOrEqual(Date.now());
  });
});

describe("seeded machine token row", () => {
  it("names the resource the token was for under the client", async () => {
    const event = machineEvents(await seed(new Date(Date.now() - 60_000)))[0]!;
    const cell = subjectCell(renderTable([auditRow(event)]));

    expect(cell).toContain("Object");
    expect(cell).toContain("dev-expenses-reader");
    expect(cell).toContain("Resource");
    expect(cell).toContain(resource.resourceIdentifier);
    // The token id is the row's own object, labelled as such; the key that signed it is not the
    // credential the row is about, so no key line prints here (cycle-13 M1).
    expect(cell).toContain("Token");
    expect(cell).toContain(event.id);
    expect(cell).not.toContain("Key ");
  });

  it("names the registered key on the rows that carry one, so the printed id resolves", async () => {
    const events = await seed(new Date(Date.now() - 60_000));
    for (const event of events) {
      const cell = subjectCell(renderTable([auditRow(event)]));
      const printed = [...cell.matchAll(/<code>([^<]+)<\/code>/g)].map(([, id]) => id);

      // A token row prints the key that signed it under its own label, so the id resolves without
      // reading as the credential the row is about (cycle-14b). A row that records no key prints
      // none: the grant rows name the resource they reached, not the key behind it.
      if (event.subjectType === "machine_access_token") {
        expect(printed, event.id).toContain(machineKid);
        expect(stripTags(cell), event.id).toContain(`Signing key ${machineKid}`);
      } else {
        expect(printed, event.id).not.toContain(machineKid);
      }
      expect(printed, event.id).not.toContain("dev-seed");
    }
  });
});

describe("machine page token endpoint", () => {
  it("prints the endpoint beside the issuer", () => {
    const html = renderDetail();

    expect(html).toMatch(
      /Issuer<\/dt>[\s\S]*?Token endpoint<\/dt>[\s\S]*?\/api\/auth\/oauth2\/token/,
    );
  });

  it("composes the endpoint on the issuer the reader is on", () => {
    expect(machineTokenEndpoint("https://weldall.example.com")).toBe(
      "https://weldall.example.com/api/auth/oauth2/token",
    );
    expect(machineTokenEndpoint("")).toBe("/api/auth/oauth2/token");
  });
});

describe("machine key last used", () => {
  it("prints Never when the only token predates the key", () => {
    mocks.machine = machineFixture();
    mocks.tokenEvents = [{ occurredAt: "2026-01-02T10:00:00.000Z", metadata: { kid: machineKid } }];

    expect(stripTags(lastUsedCell(renderDetail()))).toBe("Never");
  });

  it("prints the newest token the key could have signed", () => {
    mocks.machine = machineFixture();
    mocks.tokenEvents = [
      { occurredAt: "2026-01-02T10:00:00.000Z", metadata: { kid: machineKid } },
      { occurredAt: "2026-02-01T10:00:00.000Z", metadata: { kid: machineKid } },
    ];

    expect(lastUsedCell(renderDetail())).toContain('dateTime="2026-02-01T10:00:00.000Z"');
  });
});
