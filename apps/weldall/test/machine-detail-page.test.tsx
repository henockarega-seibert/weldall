import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "../src/app/admin/layout";
import MachinePage, { generateMetadata } from "../src/app/admin/machines/[machineId]/page";
import { MachineDetail } from "../src/app/admin/machines/machine-detail";
import { reconcileMachineAudit } from "../src/app/admin/machines/machine-audit";
import { MachinesTable } from "../src/app/admin/machines/machines-table";
import type { MachineClientDto } from "../src/server/machines/service";

const mocks = vi.hoisted(() => {
  class AdminDomainError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message);
      this.name = "AdminDomainError";
    }
  }
  return {
    AdminDomainError,
    machine: undefined as MachineClientDto | undefined,
    machines: [] as MachineClientDto[],
    accessOptions: { resources: [], scopes: [] } as Record<string, unknown>,
    redirect: vi.fn(),
    notFound: vi.fn(),
    titles: [] as string[],
    requireAdminUser: vi.fn(),
    getSession: vi.fn(),
    getMachineClient: vi.fn(),
  };
});

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: mocks.notFound,
  usePathname: () => "/admin/machines/machine-1",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("../src/server/auth/auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("../src/server/machines/service", () => ({
  getMachineClient: mocks.getMachineClient,
}));
vi.mock("../src/server/admin/service", () => ({
  ADMIN_SCOPE_KEY: "weldall:administer",
  requireAdminUser: mocks.requireAdminUser,
  AdminDomainError: mocks.AdminDomainError,
}));
vi.mock("../src/app/_components/admin-frame", () => ({
  AdminFrame: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  AdminPageChrome: ({ children }: { children: ReactNode }) => <>{children}</>,
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <>{children}</>,
  // The tab title is written in an effect, which a static render cannot run, so the
  // component's input is what this render can prove.
  HerocrumbsTitle: ({ title }: { title: string }) => {
    mocks.titles.push(title);
    return <span data-herocrumb-title={title} />;
  },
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
    if (options.queryKey[0] === "machines")
      return { data: mocks.machines, error: null, isPending: false };
    if (options.queryKey[0] === "audit")
      return { data: { items: [], total: 0 }, error: null, isPending: false };
    if (options.queryKey[0] === "access-options")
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
  mocks.accessOptions = { resources: [], scopes: [] };
  mocks.titles = [];
  mocks.getMachineClient.mockReset();
  mocks.notFound.mockImplementation(() => {
    throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_NOT_FOUND" });
  });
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

function notFoundError() {
  return new mocks.AdminDomainError("NOT_FOUND", "Machine client not found.");
}

// The form flags a required field in two places: the label word and aria-required on the input.
function inputByPlaceholder(html: string, placeholder: string): string {
  return html.match(new RegExp(`<input[^>]*placeholder="${placeholder}"[^>]*>`))?.[0] ?? "";
}

function labelForInput(html: string, input: string): string {
  const id = input.match(/id="([^"]+)"/)?.[1];
  if (!id) return "";
  return html.match(new RegExp(`<label for="${id}"[^>]*>([\\s\\S]*?)</label>`))?.[1] ?? "";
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

describe("machine detail route", () => {
  it("renders the machine at the id the inventory row links", async () => {
    mocks.machines = [machineFixture()];
    const table = renderToStaticMarkup(<MachinesTable />);
    const linkedId = table.match(/href="\/admin\/machines\/(machine-[^"#]+)"/)?.[1];
    expect(linkedId).toBe("machine-1");
    // The row links the record id, never the client id the seed also knows.
    expect(table).not.toContain("/admin/machines/dev-expenses-reader");

    mocks.getMachineClient.mockResolvedValue(machineFixture());
    const html = renderToStaticMarkup(
      await MachinePage({ params: Promise.resolve({ machineId: linkedId ?? "" }) }),
    );

    // The row's segment is the id the page reads, and the page renders that machine.
    expect(mocks.getMachineClient).toHaveBeenCalledWith("machine-1");
    expect(html).toContain("Development expenses reader");
    expect(html).toContain("expenses-a-current");
    expect(html).toContain('data-herocrumb-title="Development expenses reader"');
  });

  it("renders no spinner while the record the page read is in hand", async () => {
    mocks.getMachineClient.mockResolvedValue(machineFixture());

    const html = renderToStaticMarkup(
      await MachinePage({ params: Promise.resolve({ machineId: "machine-1" }) }),
    );

    expect(html).not.toContain("Loading machine…");
    expect(html).toContain("Development expenses reader");
  });

  it("falls back to the loading state only when no record was read", () => {
    const html = renderToStaticMarkup(<MachineDetail machineId="machine-1" />);

    expect(html).toContain("Loading machine…");
    expect(html).toContain('data-herocrumb-title="Machine"');
  });

  it("renders a not-found state for a machine the inventory does not hold", async () => {
    mocks.getMachineClient.mockRejectedValue(notFoundError());

    await expect(MachinePage({ params: Promise.resolve({ machineId: "gone" }) })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.getMachineClient).toHaveBeenCalledWith("gone");
  });

  it("does not report a storage failure as a missing machine", async () => {
    mocks.getMachineClient.mockRejectedValue(new Error("connection refused"));

    await expect(
      MachinePage({ params: Promise.resolve({ machineId: "machine-1" }) }),
    ).rejects.toThrow("connection refused");
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("names the document title after the machine", async () => {
    mocks.getMachineClient.mockResolvedValue(machineFixture());

    await expect(
      generateMetadata({ params: Promise.resolve({ machineId: "machine-1" }) }),
    ).resolves.toEqual({ title: "Development expenses reader" });
    expect(mocks.getMachineClient).toHaveBeenCalledTimes(1);
  });

  it("writes the machine's name to the tab", async () => {
    const { applyDocumentTitle } = await vi.importActual<
      typeof import("../src/app/_components/herocrumbs")
    >("../src/app/_components/herocrumbs");
    mocks.getMachineClient.mockResolvedValue(machineFixture());

    renderToStaticMarkup(
      await MachinePage({ params: Promise.resolve({ machineId: "machine-1" }) }),
    );
    vi.stubGlobal("document", { title: "" });
    applyDocumentTitle(mocks.titles.at(-1) ?? "");

    expect(document.title).toBe("Development expenses reader: Weldall");
    vi.unstubAllGlobals();
  });

  it("names the document title after a machine that is gone without throwing", async () => {
    mocks.getMachineClient.mockRejectedValue(notFoundError());

    await expect(
      generateMetadata({ params: Promise.resolve({ machineId: "gone" }) }),
    ).resolves.toEqual({ title: "Machine not found" });
  });
});

describe("machine identity fields", () => {
  it("renders the stored client id and name in their inputs", async () => {
    mocks.getMachineClient.mockResolvedValue(machineFixture());

    const html = renderToStaticMarkup(
      await MachinePage({ params: Promise.resolve({ machineId: "machine-1" }) }),
    );

    expect(inputByPlaceholder(html, "expenses-a")).toContain('value="dev-expenses-reader"');
    expect(inputByPlaceholder(html, "Expenses A")).toContain(
      'value="Development expenses reader"',
    );
  });

  it("does not label the fixed client id as a required field", async () => {
    mocks.getMachineClient.mockResolvedValue(machineFixture());

    const html = renderToStaticMarkup(
      await MachinePage({ params: Promise.resolve({ machineId: "machine-1" }) }),
    );

    const clientId = inputByPlaceholder(html, "expenses-a");
    expect(clientId).toContain('disabled=""');
    expect(clientId).not.toContain('aria-required="true"');
    expect(labelForInput(html, clientId)).not.toContain("Required");
    // The name stays editable, so it keeps the required marker.
    const nameInput = inputByPlaceholder(html, "Expenses A");
    expect(labelForInput(html, nameInput)).toContain("Required");
  });

  it("keeps the client id required while it is still editable", () => {
    const html = renderToStaticMarkup(<MachineDetail machineId={null} />);

    const clientId = inputByPlaceholder(html, "expenses-a");
    expect(clientId).toContain('value=""');
    expect(clientId).not.toContain("disabled");
    expect(clientId).toContain('aria-required="true"');
    expect(labelForInput(html, clientId)).toContain("Required");
  });
});

describe("machine key detail", () => {
  it("shows every key's identifier, creation date, revoked state, access and revoke action", () => {
    mocks.machine = machineFixture();

    const html = renderToStaticMarkup(<MachineDetail machineId="machine-1" />);

    expect(html).toContain("expenses-a-current");
    expect(html).toContain("expenses-a-retired");
    expect(html).toContain(">Created<");
    expect(html).toContain('dateTime="2026-01-05T09:00:00.000Z"');
    expect(html).toContain('dateTime="2026-01-01T08:00:00.000Z"');
    expect(html).toContain(">Active<");
    expect(html).toContain(">Revoked<");
    // The revoked key carries the date it was revoked; the active one carries no lifetime claim.
    expect(html).toContain('dateTime="2026-02-01T10:00:00.000Z"');
    expect(html).toContain("Resources: Expenses API");
    expect(html).toContain(`Scopes: ${expensesScopeKey}, expenses:create`);
    expect(html).toContain("JCEYCAgICQoLCg0ODxAREhMUFRYXGBkaGxwdHh8");
    // Only the active key can be revoked.
    expect(html.match(/>Revoke</g)).toHaveLength(1);
  });

  it("leaves last use, owner and lifetime off the page", () => {
    mocks.machine = machineFixture();

    const html = renderToStaticMarkup(<MachineDetail machineId="machine-1" />);

    expect(html).not.toContain("Last use");
    expect(html).not.toContain("No recorded use");
    expect(html).not.toContain("Expires");
    expect(html).not.toContain("No expiry");
    expect(html).not.toContain("Owner");
  });

  it("states that keys do not expire", () => {
    mocks.machine = machineFixture();

    const html = renderToStaticMarkup(<MachineDetail machineId="machine-1" />);

    expect(html).toContain("A key stays valid until it is revoked");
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
