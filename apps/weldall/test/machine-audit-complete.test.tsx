import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MachineClientDto } from "../src/server/machines/service";

const mocks = vi.hoisted(() => ({
  machine: undefined as MachineClientDto | undefined,
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  notFound: vi.fn(),
  usePathname: () => "/admin/machines/machine-1",
  useRouter: () => ({ push: vi.fn() }),
}));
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
        return { data: { items: [], total: 0 }, error: null };
      case "access-options":
        return { data: { resources: [], scopes: [] }, error: null, isPending: false };
      default:
        return { data: { items: [], total: 0 }, error: null };
    }
  },
  useMutation: () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn(), reset: vi.fn() }),
  useQueryClient: () => ({
    fetchQuery: vi.fn(),
    invalidateQueries: vi.fn(),
    setQueryData: vi.fn(),
  }),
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

import {
  MACHINE_AUDIT_NOTE,
  MACHINE_LIFECYCLE_EVENT_TYPES,
  MachineDetail,
} from "../src/app/admin/machines/machine-detail";
import { auditEventCopy } from "../src/lib/audit-event-labels";

// The seed runs on import, so the rows are read from the source that writes them.
const SEED_SOURCE = readFileSync(
  new URL("../../../packages/db/prisma/seed.dev.ts", import.meta.url),
  "utf8",
);

/** The body of the function that writes the machine's audit rows. */
function auditSeedBlock(): string {
  const start = SEED_SOURCE.indexOf("async function seedDevelopmentMachineAudit");
  expect(start, "seed.dev.ts must write the machine's audit rows").toBeGreaterThan(-1);
  return SEED_SOURCE.slice(start, SEED_SOURCE.indexOf("\n}\n", start));
}

/** One source string per row in the seed's `data: [`, split on the id it starts with. */
function auditSeedRows(): string[] {
  const rows = auditSeedBlock().split("id: `${MACHINE_AUDIT_EVENT_PREFIX}").slice(1);
  expect(rows.length, "the seed must write more than one audit row").toBeGreaterThan(1);
  return rows;
}

function seeded(row: string, field: string): string | undefined {
  return row.match(new RegExp(`\\b${field}: "([^"]+)"`))?.[1];
}

function rowFor(eventType: string): string {
  const row = auditSeedRows().find((candidate) => seeded(candidate, "eventType") === eventType);
  if (!row) throw new Error(`The seed writes no ${eventType} row.`);
  return row;
}

function machineFixture(): MachineClientDto {
  return {
    id: "machine-1",
    clientId: "dev-expenses-reader",
    name: "Development expenses reader",
    enabled: true,
    deactivatedAt: null,
    version: 1,
    createdAt: "2026-01-05T09:00:00.000Z",
    updatedAt: "2026-01-05T09:00:00.000Z",
    management: { type: "manual" },
    keys: [],
    access: { resourceIds: [], resources: [], scopeIds: [], scopeKeys: [] },
  };
}

/** The rendered text, with the entities React escapes put back. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function renderDetail(): string {
  mocks.machine = machineFixture();
  return renderToStaticMarkup(<MachineDetail machineId="machine-1" />);
}

beforeEach(() => {
  mocks.machine = undefined;
});

describe("seeded machine audit trail", () => {
  it("records the creation, the key registration and the access grant", () => {
    const recorded = auditSeedRows().map((row) => seeded(row, "eventType"));

    for (const eventType of MACHINE_LIFECYCLE_EVENT_TYPES)
      expect(recorded, `the seed must record ${eventType}`).toContain(eventType);
  });

  it("names the machine and the key the seed writes, not a literal", () => {
    expect(SEED_SOURCE).toContain("machine: machineAudit.machine,");
    expect(SEED_SOURCE).toContain("key: machineAudit.key,");
    expect(SEED_SOURCE).toContain("audience: expenses.resourceIdentifier,");

    // The client id is what the machine page filters its token history by.
    for (const row of auditSeedRows()) expect(row).toContain("clientId: machine.clientId");
    // A key registration is stored under the key's own id, as the server stores it.
    expect(rowFor("machine_key.registered")).toContain("subjectId: key.id");
    expect(rowFor("machine_client.created")).toContain("subjectId: machine.id");
    expect(rowFor("machine_access.replaced")).toContain("subjectId: machine.id");
  });

  it("carries a refused and a failed token request, so the Outcome filter has a witness", () => {
    const outcomes = auditSeedRows().map((row) => seeded(row, "outcome"));

    expect(outcomes).toContain("success");
    expect(outcomes).toContain("denied");
    expect(outcomes).toContain("failed");
    expect(seeded(rowFor("machine_token.denied"), "reasonCode")).toBe("scope_not_granted");
    expect(seeded(rowFor("machine_token.failed"), "reasonCode")).toBe("internal_error");
  });

  it("timestamps each row at or after the record it describes, and never in the future", () => {
    expect(rowFor("machine_client.created")).toContain("occurredAt: machine.createdAt");
    expect(rowFor("machine_key.registered")).toContain("occurredAt: registeredAt");
    // The key cannot be registered before the machine exists.
    expect(auditSeedBlock()).toContain(
      "Math.max(machine.createdAt.getTime(), key.createdAt.getTime())",
    );
    // A fresh database seeds the machine and its trail in the same second.
    expect(auditSeedBlock()).toContain("Math.min(now, registeredAt.getTime() + offsetMs)");
  });

  it("rebuilds only its own rows, so a second run leaves one trail", () => {
    expect(auditSeedBlock()).toContain(
      "deleteMany({ where: { id: { startsWith: MACHINE_AUDIT_EVENT_PREFIX } } })",
    );
  });
});

describe("machine page audit section", () => {
  it("states the lifecycle the log records and opens the machine's own rows", () => {
    const html = renderDetail();
    const rendered = text(html);

    expect(rendered).toContain(MACHINE_AUDIT_NOTE);
    for (const eventType of MACHINE_LIFECYCLE_EVENT_TYPES)
      expect(rendered, `the page must name ${eventType}`).toContain(
        auditEventCopy(eventType).label,
      );
    expect(html).toContain('href="/admin/audit?subject=machine-1"');
  });

  it("says nothing about a log on the registration form, which has no machine yet", () => {
    expect(renderToStaticMarkup(<MachineDetail machineId={null} />)).not.toContain("/admin/audit");
  });
});
