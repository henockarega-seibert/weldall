import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MachineClientDto } from "../src/server/machines/service";

const mocks = vi.hoisted(() => ({
  machine: undefined as MachineClientDto | undefined,
  machines: [] as MachineClientDto[],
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
      case "machines":
        return { data: mocks.machines, error: null };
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
import { machineAuditHref } from "../src/app/admin/machines/machine-audit";
import { MachinesTable } from "../src/app/admin/machines/machines-table";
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

const publicJwk = {
  crv: "P-256",
  kty: "EC",
  x: "f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU",
  y: "x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0",
} as const;

function machineFixture(overrides: Partial<MachineClientDto> = {}): MachineClientDto {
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
    keys: [
      {
        id: "key-1",
        kid: "expenses-a-current",
        publicJwk,
        thumbprint: "JCEYCAgICQoLCg0ODxAREhMUFRYXGBkaGxwdHh8",
        revokedAt: null,
        createdAt: "2026-01-05T09:00:00.000Z",
      },
    ],
    access: { resourceIds: [], resources: [], scopeIds: [], scopeKeys: [] },
    // The two events name different administrators, so a page that prints the creator on a key row
    // fails the test below.
    evidence: {
      createdBy: "jane.adams@example.com",
      lastTokenIssuedAt: "2026-02-03T11:00:00.000Z",
      registeredBy: { "key-1": "sam.rivera@example.com" },
    },
    ...overrides,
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
  mocks.machines = [];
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
    // The log prints a machine row's subject as the client id, so the link carries that value; the
    // record id filters on a subject no row prints and returns nothing.
    expect(machineAuditHref(machineFixture())).toBe("/admin/audit?subject=dev-expenses-reader");
    expect(html).toContain(`href="${machineAuditHref(machineFixture())}"`);
    expect(html).not.toContain("/admin/audit?subject=machine-1");
  });

  it("names token issuance and refusal, so the link's token rows have a label", () => {
    const rendered = text(renderDetail());

    expect(rendered).toContain(auditEventCopy("machine_token.issued").label);
    expect(rendered).toContain(auditEventCopy("machine_token.denied").label);
    expect(rendered).toContain(auditEventCopy("machine_token.denied").description);
  });

  it("says nothing about a log on the registration form, which has no machine yet", () => {
    expect(renderToStaticMarkup(<MachineDetail machineId={null} />)).not.toContain("/admin/audit");
  });
});

describe("machine page evidence", () => {
  it("names the creator and the registrar the audit events name, beside their timestamps", () => {
    const html = renderDetail();
    const created = html.split(">Created</dt>")[1]?.split("</dd>")[0] ?? "";
    const keyRow = html.split("expenses-a-current")[1]?.split("</tr>")[0] ?? "";

    // The creation event names the administrator, and the record carries the instant.
    expect(created).toContain('dateTime="2026-01-05T09:00:00.000Z"');
    expect(created).toContain("by jane.adams@example.com");
    // The key row names the administrator its own registration event names, not the machine's creator.
    expect(keyRow).toContain('dateTime="2026-01-05T09:00:00.000Z"');
    expect(keyRow).toContain("by sam.rivera@example.com");
    expect(keyRow).not.toContain("by jane.adams@example.com");
  });

  it("says the log holds no creation event rather than naming a creator", () => {
    mocks.machine = machineFixture({ evidence: undefined });

    const html = renderToStaticMarkup(<MachineDetail machineId="machine-1" />);

    expect(html).toContain("The audit log holds no creation event");
    expect(html).not.toContain("by jane.adams@example.com");
  });
});

describe("machine list evidence", () => {
  it("prints created, created by and the last token the list query carries", () => {
    mocks.machines = [machineFixture()];

    const html = renderToStaticMarkup(<MachinesTable />);

    // The three headers are named by their own labels, not by the legend's definitions.
    expect(html).toContain('aria-label="Created"');
    expect(html).toContain('aria-label="Created by"');
    expect(html).toContain('aria-label="Last token issued"');
    // The instant in the log's format, the administrator beside it, and the newest token issued.
    expect(html).toContain("Jan 5, 2026, 9:00:00 AM UTC");
    expect(html).toContain("jane.adams@example.com");
    expect(html).toContain("Feb 3, 2026, 11:00:00 AM UTC");
  });

  it("says Never and Not recorded rather than leaving the cells empty", () => {
    mocks.machines = [machineFixture({ evidence: undefined })];

    const html = renderToStaticMarkup(<MachinesTable />);

    expect(html).toContain(">Never<");
    expect(html).toContain(">Not recorded<");
  });
});
