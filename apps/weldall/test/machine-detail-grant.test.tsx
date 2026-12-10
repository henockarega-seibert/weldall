import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MachineDetail } from "../src/app/admin/machines/machine-detail";
import type { MachineClientDto } from "../src/server/machines/service";

const mocks = vi.hoisted(() => ({
  machine: undefined as MachineClientDto | undefined,
  accessOptions: { resources: [], scopes: [] } as {
    resources: Array<{ id: string; name: string; resourceIdentifier: string; enabled: boolean }>;
    scopes: Array<{ id: string; key: string }>;
  },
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
    },
  }),
}));

beforeEach(() => {
  mocks.machine = undefined;
  mocks.accessOptions = { resources: [], scopes: [] };
});

afterEach(() => {
  vi.clearAllMocks();
});

const publicJwk = {
  crv: "P-256",
  kty: "EC",
  x: "f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU",
  y: "x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0",
} as const;

const expenses = {
  id: "resource-1",
  key: "expenses",
  name: "Expenses API",
  resourceIdentifier: "https://expenses.example/api",
};
const invoices = {
  id: "resource-2",
  key: "invoices",
  name: "Invoices API",
  resourceIdentifier: "https://invoices.example/api",
};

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
    access: {
      resourceIds: [expenses.id, invoices.id],
      resources: [expenses, invoices],
      scopeIds: ["scope-1", "scope-2"],
      scopeKeys: ["expenses:read", "expenses:create"],
    },
    ...overrides,
  };
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, "").trim();
}

/** The trigger content of the picker whose field label is `label`. */
function triggerContent(html: string, label: string): string {
  const labelled = [...html.matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label>/g)].find(
    ([, , content]) => stripTags(content) === label,
  );
  const id = labelled?.[1].match(/for="([^"]+)"/)?.[1];
  if (!id) return "";
  return html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>([\\s\\S]*?)</button>`))?.[1] ?? "";
}

function renderDetail() {
  return renderToStaticMarkup(<MachineDetail machineId="machine-1" />);
}

describe("machine grant pickers", () => {
  it("renders the stored resources as selected options instead of the placeholder", () => {
    mocks.machine = machineFixture();
    mocks.accessOptions = {
      resources: [
        { ...expenses, enabled: true },
        { ...invoices, enabled: true },
        {
          id: "resource-3",
          name: "Reports API",
          resourceIdentifier: "https://reports.example/api",
          enabled: true,
        },
      ],
      scopes: [],
    };

    const trigger = triggerContent(renderDetail(), "Resources");

    // The badges carry the two granted resources, and the ungranted third one is not selected.
    expect(trigger).toContain("Expenses API");
    expect(trigger).toContain("Invoices API");
    expect(trigger).not.toContain("Reports API");
    expect(trigger).not.toContain("Choose resources…");
  });

  it("renders the stored scopes as selected options instead of the placeholder", () => {
    mocks.machine = machineFixture();
    mocks.accessOptions = {
      resources: [],
      scopes: [
        { id: "scope-1", key: "expenses:read" },
        { id: "scope-2", key: "expenses:create" },
        { id: "scope-3", key: "expenses:admin" },
      ],
    };

    const trigger = triggerContent(renderDetail(), "Scopes");

    expect(trigger).toContain("expenses:read");
    expect(trigger).toContain("expenses:create");
    expect(trigger).not.toContain("expenses:admin");
    expect(trigger).not.toContain("Choose scopes…");
  });
});

describe("machine grant summary", () => {
  it("summarises the stored grant inside the machine access section", () => {
    mocks.machine = machineFixture();
    mocks.accessOptions = {
      resources: [
        { ...expenses, enabled: true },
        { ...invoices, enabled: true },
      ],
      scopes: [
        { id: "scope-1", key: "expenses:read" },
        { id: "scope-2", key: "expenses:create" },
      ],
    };

    const html = renderDetail();
    const summary =
      "Granted now: 2 resources (Expenses API, Invoices API), 2 scopes (expenses:read, expenses:create).";

    expect(html).toContain(summary);
    // It sits in the access section, above the editor it describes.
    const heading = html.indexOf('id="machine-access-title"');
    const line = html.indexOf(summary);
    const save = html.indexOf("Save access");
    expect(heading).toBeGreaterThan(-1);
    expect(line).toBeGreaterThan(heading);
    expect(save).toBeGreaterThan(line);
  });

  it("names a one-resource, one-scope grant in the singular", () => {
    mocks.machine = machineFixture({
      access: {
        resourceIds: [expenses.id],
        resources: [expenses],
        scopeIds: ["scope-1"],
        scopeKeys: ["expenses:read"],
      },
    });

    expect(renderDetail()).toContain(
      "Granted now: 1 resource (Expenses API), 1 scope (expenses:read).",
    );
  });
});
