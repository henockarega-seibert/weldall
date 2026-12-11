import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEVELOPMENT_MACHINE_KID,
  seedDevelopmentUsageEvents,
} from "../../../packages/db/prisma/seed.dev-users";
import { MachineDetail } from "../src/app/admin/machines/machine-detail";
import type { MachineClientDto } from "../src/server/machines/service";

type TokenEvent = { occurredAt: string; metadata: unknown };

const mocks = vi.hoisted(() => ({
  machine: undefined as MachineClientDto | undefined,
  tokenEvents: [] as TokenEvent[],
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  notFound: vi.fn(),
  usePathname: () => "/admin/machines/machine-1",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <>{children}</>,
  HerocrumbsTitle: ({ title }: { title: string }) => <span data-herocrumb-title={title} />,
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey: unknown[]; initialData?: unknown }) => {
    if (options.queryKey[0] === "machine") {
      const data = mocks.machine ?? options.initialData;
      return { data, error: null, isPending: !data };
    }
    if (options.queryKey[0] === "machine-token-events")
      return { data: { items: mocks.tokenEvents, total: mocks.tokenEvents.length }, error: null };
    if (options.queryKey[0] === "access-options")
      return { data: { resources: [], scopes: [] }, error: null, isPending: false };
    return { data: undefined, error: null, isPending: false };
  },
  useMutation: () => ({
    isPending: false,
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    reset: vi.fn(),
  }),
  useQueryClient: () => ({
    fetchQuery: vi.fn(),
    invalidateQueries: vi.fn(),
    setQueryData: vi.fn(),
  }),
}));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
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

beforeEach(() => {
  mocks.machine = undefined;
  mocks.tokenEvents = [];
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const publicJwk = {
  crv: "P-256",
  kty: "EC",
  x: "f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU",
  y: "x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0",
} as const;

/** The key the seeded development machine registers, the kid the machine page prints. */
const machineKid = "dev-m2m-e2e";
const idleKid = "expenses-a-2026-01";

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
    keys: [
      {
        id: "key-1",
        kid: machineKid,
        publicJwk,
        thumbprint: "JCEYCAgICQoLCg0ODxAREhMUFRYXGBkaGxwdHh8",
        revokedAt: null,
        createdAt: "2026-01-05T09:00:00.000Z",
      },
      {
        id: "key-2",
        kid: idleKid,
        publicJwk,
        thumbprint: "KCEYCAgICQoLCg0ODxAREhMUFRYXGBkaGxwdHh8",
        revokedAt: null,
        createdAt: "2026-01-06T09:00:00.000Z",
      },
    ],
    access: {
      resourceIds: ["resource-1"],
      resources: [
        {
          id: "resource-1",
          key: "expenses",
          name: "Expenses API",
          resourceIdentifier: "https://expenses.example/api",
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

/** The registered-keys table alone, so a row assertion cannot match another section's markup. */
function keyTable(html: string): string {
  const group = html.match(
    /role="group" aria-label="Registered public keys"[\s\S]*?(<table[\s\S]*?<\/table>)/,
  )?.[1];
  if (!group) throw new Error("The key table did not render.");
  return group;
}

function headerCells(table: string): string[] {
  return [...table.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map(([, content]) =>
    stripTags(content),
  );
}

/** The cells of the body row whose key id is `kid`, in header order. */
function keyRowCells(table: string, kid: string): string[] {
  const row = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map(([, content]) => content)
    .find((content) => stripTags(content).includes(kid));
  if (!row) throw new Error(`The key row for ${kid} did not render.`);
  return [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(([, content]) => content);
}

/** The last-used cell of a key row, which follows Key ID, Status and Created. */
function lastUsedCell(table: string, kid: string): string {
  return keyRowCells(table, kid)[3] ?? "";
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

describe("machine key row", () => {
  it("names every column header in the key table", () => {
    const headers = headerCells(keyTable(renderDetail()));
    expect(headers).toEqual([
      "Key ID",
      "Status",
      "Created",
      "Last used",
      "Access",
      "Thumbprint",
      "Actions",
    ]);
    // An unnamed header leaves a column a screen reader announces as nothing.
    for (const header of headers) expect(header).not.toBe("");
  });

  it("shows the newest token each key signed as its last use", () => {
    mocks.machine = machineFixture();
    mocks.tokenEvents = [
      { occurredAt: "2026-01-02T10:00:00.000Z", metadata: { kid: machineKid } },
      { occurredAt: "2026-02-01T10:00:00.000Z", metadata: { kid: machineKid } },
      { occurredAt: "2026-01-03T10:00:00.000Z", metadata: { kid: "retired-key" } },
    ];
    const table = keyTable(renderToStaticMarkup(<MachineDetail machineId="machine-1" />));

    expect(lastUsedCell(table, machineKid)).toContain('dateTime="2026-02-01T10:00:00.000Z"');
    expect(lastUsedCell(table, machineKid)).not.toContain("2026-01-02");
  });

  it("prints Never for a key the audit log holds no token for", () => {
    mocks.machine = machineFixture();
    mocks.tokenEvents = [{ occurredAt: "2026-02-01T10:00:00.000Z", metadata: { kid: machineKid } }];
    const table = keyTable(renderToStaticMarkup(<MachineDetail machineId="machine-1" />));

    expect(stripTags(lastUsedCell(table, idleKid))).toBe("Never");
  });
});

describe("development machine key id", () => {
  const resource = {
    key: "expenses",
    resourceIdentifier: "https://expenses.example/api",
    authorizationServer: "https://auth.example",
    downstreamClientId: "expenses-api",
    scopes: [{ scope: { key: "expenses:read" } }],
  };

  /** A Prisma stand-in holding only the calls the usage seed makes. */
  function stubDatabase(events: Array<{ eventType: string; metadata: unknown }>) {
    return {
      auditEvent: {
        createMany: async (input: { data: Array<{ eventType: string; metadata: unknown }> }) => {
          events.push(...input.data);
          return { count: input.data.length };
        },
        deleteMany: async () => ({ count: 0 }),
      },
      downstreamResource: { findMany: async () => [resource] },
    } as unknown as Parameters<typeof seedDevelopmentUsageEvents>[0];
  }

  async function seededMachineKid(): Promise<unknown[]> {
    const events: Array<{ eventType: string; metadata: unknown }> = [];
    await seedDevelopmentUsageEvents(stubDatabase(events));
    return events
      .filter(({ eventType }) => eventType === "machine_token.issued")
      .map(({ metadata }) => (metadata as { kid?: unknown }).kid);
  }

  it("writes the key id the machine page prints", async () => {
    const kids = await seededMachineKid();
    expect(kids.length).toBeGreaterThan(0);
    // seed.dev.ts writes the key row from DEV_M2M_SIGNING_KID, so the events follow the same value.
    const expected = process.env.DEV_M2M_SIGNING_KID ?? DEVELOPMENT_MACHINE_KID;
    for (const kid of kids) expect(kid).toBe(expected);
    // The default is the kid the seeded machine row carries, so the audit row and the page agree.
    expect(DEVELOPMENT_MACHINE_KID).toBe(machineKid);
  });

  it("follows the variable seed.dev.ts writes the machine key row from", async () => {
    vi.stubEnv("DEV_M2M_SIGNING_KID", "rotated-machine-key");
    for (const kid of await seededMachineKid()) expect(kid).toBe("rotated-machine-key");
  });
});
