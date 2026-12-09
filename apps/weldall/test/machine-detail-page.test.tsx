import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "../src/app/admin/layout";
import { MachineDetail, keyLastUse } from "../src/app/admin/machines/machine-detail";
import { reconcileMachineAudit } from "../src/app/admin/machines/machine-audit";
import { MachinesTable } from "../src/app/admin/machines/machines-table";
import type { MachineClientDto } from "../src/server/machines/service";

const mocks = vi.hoisted(() => ({
  machine: undefined as MachineClientDto | undefined,
  machines: [] as MachineClientDto[],
  auditItems: [] as {
    clientId: string | null;
    occurredAt: string;
    metadata: unknown;
  }[],
  accessOptions: { resources: [], scopes: [] } as Record<string, unknown>,
  redirect: vi.fn(),
  requireAdminUser: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("../src/server/auth/auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("../src/server/admin/service", () => ({
  ADMIN_SCOPE_KEY: "weldall:administer",
  requireAdminUser: mocks.requireAdminUser,
}));
vi.mock("../src/app/_components/admin-frame", () => ({
  AdminFrame: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  AdminPageChrome: ({ children }: { children: ReactNode }) => <>{children}</>,
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    if (queryKey[0] === "machine")
      return { data: mocks.machine, error: null, isPending: !mocks.machine };
    if (queryKey[0] === "machines") return { data: mocks.machines, error: null, isPending: false };
    if (queryKey[0] === "audit")
      return {
        data: { items: mocks.auditItems, total: mocks.auditItems.length },
        error: null,
        isPending: false,
      };
    if (queryKey[0] === "access-options")
      return { data: mocks.accessOptions, error: null, isPending: false };
    return { data: undefined, error: null, isPending: false };
  },
  useMutation: () => ({
    isPending: false,
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    reset: vi.fn(),
  }),
  useQueryClient: () => ({ invalidateQueries: vi.fn(), setQueryData: vi.fn() }),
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
      auditEvents: { list: { queryOptions: () => ({ queryKey: ["audit"] }) } },
    },
  }),
}));

beforeEach(() => {
  mocks.machine = undefined;
  mocks.machines = [];
  mocks.auditItems = [];
  mocks.accessOptions = { resources: [], scopes: [] };
});

afterEach(() => {
  vi.clearAllMocks();
});

const expensesScopeKey = "expenses:read";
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
      {
        id: "key-2",
        kid: "expenses-a-retired",
        publicJwk,
        thumbprint: "KCEYCAgICQoLCg0ODxAREhMUFRYXGBkaGxwdHh8",
        revokedAt: "2026-02-01T10:00:00.000Z",
        createdAt: "2026-01-01T08:00:00.000Z",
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
      scopeIds: ["scope-1", "scope-2"],
      scopeKeys: [expensesScopeKey, "expenses:create"],
    },
    ...overrides,
  };
}

describe("machine credential administration gate", () => {
  it("redirects a visitor without a session to the login page", async () => {
    mocks.getSession.mockResolvedValue(null);

    await AdminLayout({ children: <p>machine detail</p> });

    expect(mocks.redirect).toHaveBeenCalledWith("/login");
    expect(mocks.requireAdminUser).not.toHaveBeenCalled();
  });

  it("redirects a signed-in user without welddall:administer to access denied", async () => {
    mocks.getSession.mockResolvedValue({ user: { id: "user-1" } });
    mocks.requireAdminUser.mockRejectedValue(new Error("Administrator access is required."));

    await AdminLayout({ children: <p>machine detail</p> });

    expect(mocks.requireAdminUser).toHaveBeenCalledWith("user-1");
    expect(mocks.redirect).toHaveBeenCalledWith("/access-denied");
  });

  it("renders the machine detail for an administrator", async () => {
    mocks.getSession.mockResolvedValue({ user: { id: "user-1" } });
    mocks.requireAdminUser.mockResolvedValue({ id: "user-1" });

    const html = renderToStaticMarkup(await AdminLayout({ children: <p>machine detail</p> }));

    expect(html).toContain("machine detail");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe("machine key detail", () => {
  it("shows every key's identifier, issue date, expiry, last use, access and revoke action", () => {
    mocks.machine = machineFixture();
    mocks.auditItems = [
      {
        clientId: "dev-expenses-reader",
        occurredAt: "2026-02-03T11:30:00.000Z",
        metadata: { kid: "expenses-a-current" },
      },
      {
        clientId: "dev-expenses-reader",
        occurredAt: "2026-02-02T07:00:00.000Z",
        metadata: { kid: "expenses-a-current" },
      },
      {
        clientId: "dev-expenses-reader",
        occurredAt: "2026-02-04T07:00:00.000Z",
        metadata: { kid: "dev-seed" },
      },
      {
        clientId: "another-client",
        occurredAt: "2026-02-05T07:00:00.000Z",
        metadata: { kid: "expenses-a-retired" },
      },
    ];

    const html = renderToStaticMarkup(<MachineDetail machineId="machine-1" />);

    expect(html).toContain("expenses-a-current");
    expect(html).toContain("expenses-a-retired");
    expect(html).toContain('dateTime="2026-01-05T09:00:00.000Z"');
    expect(html).toContain("No expiry");
    expect(html).toContain('dateTime="2026-02-01T10:00:00.000Z"');
    // Last use comes from this client's own token issues, newest first.
    expect(html).toContain('dateTime="2026-02-03T11:30:00.000Z"');
    expect(html).toContain("No recorded use");
    expect(html).toContain("Resources: Expenses API");
    expect(html).toContain(`Scopes: ${expensesScopeKey}, expenses:create`);
    expect(html).toContain("JCEYCAgICQoLCg0ODxAREhMUFRYXGBkaGxwdHh8");
    // Only the active key can be revoked.
    expect(html.match(/>Revoke</g)).toHaveLength(1);
  });

  it("states that keys do not expire", () => {
    mocks.machine = machineFixture();

    const html = renderToStaticMarkup(<MachineDetail machineId="machine-1" />);

    expect(html).toContain("A key stays valid until it is revoked");
  });
});

describe("keyLastUse", () => {
  it("keeps the newest issue per key ID for the client and ignores other clients", () => {
    const lastUse = keyLastUse("client-1", [
      { clientId: "client-1", occurredAt: "2026-02-03T11:30:00.000Z", metadata: { kid: "a" } },
      { clientId: "client-1", occurredAt: "2026-02-02T07:00:00.000Z", metadata: { kid: "a" } },
      { clientId: "client-1", occurredAt: "2026-02-09T07:00:00.000Z", metadata: { kid: "b" } },
      { clientId: "client-2", occurredAt: "2026-03-09T07:00:00.000Z", metadata: { kid: "a" } },
      { clientId: "client-1", occurredAt: "2026-04-09T07:00:00.000Z", metadata: null },
      { clientId: "client-1", occurredAt: "2026-05-09T07:00:00.000Z", metadata: { kid: 7 } },
    ]);

    expect([...lastUse]).toEqual([
      ["a", "2026-02-03T11:30:00.000Z"],
      ["b", "2026-02-09T07:00:00.000Z"],
    ]);
  });
});

describe("machine inventory reconciliation", () => {
  it("separates development seed clients from clients the inventory does not know", () => {
    expect(
      reconcileMachineAudit(
        ["dev-expenses-reader", "production-client"],
        ["dev-expenses-reader", "dev-invoice-sync", "production-client", "rogue-client"],
      ),
    ).toEqual({ seed: ["dev-invoice-sync"], unknown: ["rogue-client"] });
  });

  it("says the development seed wrote the token events it does not inventory", () => {
    mocks.machines = [machineFixture()];

    const html = renderToStaticMarkup(<MachinesTable auditClientIds={["dev-invoice-sync"]} />);

    expect(html).toContain("development seed");
    expect(html).toContain("dev-invoice-sync");
    expect(html).not.toContain("Tokens were issued for a client the inventory does not hold");
  });

  it("fails loudly when a token was issued for a client the inventory does not hold", () => {
    mocks.machines = [machineFixture()];

    const html = renderToStaticMarkup(<MachinesTable auditClientIds={["rogue-client"]} />);

    expect(html).toContain("Tokens were issued for a client the inventory does not hold");
    expect(html).toContain("rogue-client");
  });

  it("links the resource and scope counts to the machine access section", () => {
    mocks.machines = [machineFixture()];

    const html = renderToStaticMarkup(<MachinesTable />);

    expect(html).toContain('href="/admin/machines/machine-1#machine-access-title"');
    expect(html).toContain(">1 resource<");
    expect(html).toContain(">2 scopes<");
  });
});
