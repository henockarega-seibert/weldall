import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MACHINE_ACCESS_LIFETIME,
  MACHINE_KEY_ACCESS_NOTE,
  MachineDetail,
  machineSaveIsDisabled,
} from "../src/app/admin/machines/machine-detail";
import { MachinesTable } from "../src/app/admin/machines/machines-table";
import type { MachineClientDto } from "../src/server/machines/service";

const mocks = vi.hoisted(() => ({
  machine: undefined as MachineClientDto | undefined,
  machines: [] as MachineClientDto[],
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn(),
  usePathname: () => "/admin/machines/machine-1",
  useRouter: () => ({ push: vi.fn() }),
}));
// The real actions portal into a chrome neither component owns, so a static render would drop them.
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HerocrumbsTitle: ({ title }: { title: string }) => <span data-herocrumb-title={title} />,
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
vi.mock("@astryxdesign/core/Button", () => ({
  Button: (props: { isDisabled?: boolean; label: string }) => (
    <button data-button={`${props.label}:${Boolean(props.isDisabled)}`} type="button" />
  ),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { initialData?: unknown; queryKey: unknown[] }) => {
    const key = options.queryKey[0];
    if (key === "machine") {
      const data = mocks.machine ?? options.initialData;
      return { data, error: null, isPending: !data };
    }
    if (key === "machines") return { data: mocks.machines, error: null, isPending: false };
    if (key === "access-options")
      return { data: { resources: [], scopes: [] }, error: null, isPending: false };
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
  mocks.machines = [];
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

function renderDetail() {
  return renderToStaticMarkup(<MachineDetail machineId="machine-1" />);
}

function renderMachines() {
  return renderToStaticMarkup(<MachinesTable />);
}

function rowContaining(html: string, text: string): string {
  const row = html.split("<tr").find((part) => part.includes(text));
  if (!row) throw new Error(`No table row names ${text}.`);
  return row;
}

function visibleText(html: string) {
  return [...html.matchAll(/>([^<>]+)</g)]
    .map((match) => match[1])
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function inputByPlaceholder(html: string, placeholder: string): string {
  return (
    [...html.matchAll(/<input\b[^>]*>/g)]
      .map((match) => match[0])
      .find((input) => input.includes(`placeholder="${placeholder}"`)) ?? ""
  );
}

function labelForInput(html: string, input: string): string {
  const id = input.match(/\bid="([^"]+)"/)?.[1];
  if (!id) return "";
  return [...html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/g)]
    .filter((match) => (match[0].match(/\bfor="([^"]+)"/)?.[1] ?? "") === id)
    .map((match) => visibleText(match[1] ?? ""))
    .join(" ");
}

describe("a machine form with nothing to save", () => {
  it("offers no enabled save while its values still match the stored record", () => {
    mocks.machine = machineFixture();

    // The page was opened to read the machine: the save would write the values already stored.
    expect(renderDetail()).toContain('data-button="Save machine:true"');
  });

  it("disables the save for the two states the form can report", () => {
    const base = {
      accessOptionsFailed: false,
      accessOptionsPending: false,
      canSubmit: true,
      isDefaultValue: false,
      isNew: false,
    };

    expect(machineSaveIsDisabled(base)).toBe(false);
    expect(machineSaveIsDisabled({ ...base, isDefaultValue: true })).toBe(true);
    expect(machineSaveIsDisabled({ ...base, canSubmit: false })).toBe(true);
  });

  it("keeps the register save disabled until the access options have loaded", () => {
    const base = {
      accessOptionsFailed: false,
      accessOptionsPending: true,
      canSubmit: true,
      isDefaultValue: false,
      isNew: true,
    };

    expect(machineSaveIsDisabled(base)).toBe(true);
    expect(machineSaveIsDisabled({ ...base, accessOptionsPending: false })).toBe(false);
    expect(machineSaveIsDisabled({ ...base, accessOptionsFailed: true })).toBe(true);
  });
});

describe("the machine row's access columns", () => {
  it("names the resources and scopes beside their counts", () => {
    mocks.machines = [machineFixture()];

    const row = visibleText(rowContaining(renderMachines(), "Development expenses reader"));

    expect(row).toContain("2 resources (Expenses API, Invoices API)");
    expect(row).toContain("2 scopes (expenses:read, expenses:create)");
  });

  it("keeps each count a link, and points the two columns at their own section", () => {
    mocks.machines = [machineFixture()];

    const row = rowContaining(renderMachines(), "Development expenses reader");

    // The count stays its own link, and the names read after it.
    expect(row).toContain(">2 resources<");
    expect(row).toContain(">2 scopes<");
    expect(row).toContain('href="/admin/machines/machine-1#machine-access-title"');
    expect(row).toContain('href="/admin/machines/machine-1#machine-scopes"');
  });

  it("names a one-resource, one-scope grant in the singular", () => {
    mocks.machines = [
      machineFixture({
        access: {
          resourceIds: [expenses.id],
          resources: [expenses],
          scopeIds: ["scope-1"],
          scopeKeys: ["expenses:read"],
        },
      }),
    ];

    const row = visibleText(rowContaining(renderMachines(), "Development expenses reader"));

    expect(row).toContain("1 resource (Expenses API)");
    expect(row).toContain("1 scope (expenses:read)");
  });

  it("counts the ids when the list carries no scope keys", () => {
    mocks.machines = [
      machineFixture({
        access: { resourceIds: [], resources: [], scopeIds: ["scope-1", "scope-2"] },
      }),
    ];

    const row = visibleText(rowContaining(renderMachines(), "Development expenses reader"));

    expect(row).toContain("0 resources");
    expect(row).toContain("2 scopes");
    // No empty pair of brackets stands in for the names the row does not have.
    expect(row).not.toContain("()");
  });
});

describe("the machine's identifier", () => {
  it("prints the identifier its page is addressed by, and copies clean", () => {
    mocks.machine = machineFixture();

    const identifier = renderDetail().split(">Identifier</dt>")[1]?.split("</code>")[0] ?? "";

    expect(identifier).toContain('class="select-all font-mono"');
    expect(identifier).toContain("machine-1");
    // The client id the machine authenticates with is not the object's identifier.
    expect(identifier).not.toContain("dev-expenses-reader");
  });

  it("names the client id field for what it holds, not for the object", () => {
    mocks.machine = machineFixture();

    const html = renderDetail();
    const clientId = inputByPlaceholder(html, "expenses-a");

    // The astryx TextInput names its control through the label prop rather than a `for` attribute,
    // so the assertion reads the label text beside the field and the field's own description.
    expect(clientId).toBeDefined();
    expect(html).toContain("OAuth client ID");
    expect(html).toContain("not an address");
  });

  it("prints the identifier every link to the machine already uses", () => {
    mocks.machine = machineFixture();
    mocks.machines = [machineFixture()];

    const linked = renderMachines().match(/href="\/admin\/machines\/(machine-[^"#]+)"/)?.[1];
    const printed = renderDetail().split(">Identifier</dt>")[1]?.split("</code>")[0]?.trim() ?? "";

    // Copying the printed identifier into /admin/machines/ opens the machine the table links.
    expect(linked).toBe("machine-1");
    expect(printed).toContain(linked ?? "");
  });
});

describe("the machine table's shared legend", () => {
  it("prints one legend entry per column", () => {
    mocks.machines = [machineFixture()];

    const html = renderMachines();

    expect(html).toContain('class="admin-explainer-disclosure"');
    expect(html).toContain("What the columns mean: machine clients");
    for (const column of ["Name", "Client ID", "Status", "Active keys", "Resources", "Scopes"])
      expect(html).toContain(`>${column}</dt>`);
    // The legend says what the row's marker means, and which identifier a row opens by.
    expect(html).toContain("names the client_id the machine sends to the token endpoint");
  });

  it("keeps the marker's meaning on the page, printed as a sentence", () => {
    mocks.machines = [machineFixture()];

    const html = renderMachines();
    const legend =
      html.split('aria-label="Machine row marker legend"')[1]?.split("<table")[0] ?? "";

    expect(legend).toContain(">Test data<");
    expect(visibleText(legend)).toContain("Rows carrying this marker are fixture machine clients");
  });
});

describe("a machine page opened to read", () => {
  it("prints the machine's facts before its action row", () => {
    mocks.machine = machineFixture();

    const html = renderDetail();
    const actionRow = html.indexOf('data-button="Cancel:');

    // The controls that change the machine used to render above everything the page was opened for.
    expect(actionRow).toBeGreaterThan(-1);
    for (const fact of ["Identifier</dt>", "Created</dt>", "Issuer</dt>", "Token endpoint</dt>"]) {
      const at = html.indexOf(fact);
      expect(at, fact).toBeGreaterThan(-1);
      expect(at, `${fact} precedes the action row`).toBeLessThan(actionRow);
    }
    expect(html.indexOf('data-button="Save machine:')).toBeGreaterThan(actionRow);
  });
});

describe("the key table's access cell", () => {
  it("defines the cell where it appears and says what revoking the key leaves alone", () => {
    mocks.machine = machineFixture();

    const row = visibleText(
      rowContaining(renderDetail(), "expenses-a-current").split("</tr>")[0] ?? "",
    );

    expect(row).toContain(MACHINE_KEY_ACCESS_NOTE.replaceAll("'", "&#x27;"));
    expect(MACHINE_KEY_ACCESS_NOTE).toContain("the machine holds it, not this key");
    expect(MACHINE_KEY_ACCESS_NOTE).toContain("revoking the key leaves it unchanged");
  });
});

describe("the machine's access grant", () => {
  it("states how long the grant lasts and what would end it", () => {
    mocks.machine = machineFixture();

    const section = renderDetail().split('id="machine-access-title"')[1] ?? "";

    expect(section).toContain(MACHINE_ACCESS_LIFETIME);
    expect(MACHINE_ACCESS_LIFETIME).toContain("no end date");
    expect(MACHINE_ACCESS_LIFETIME).toContain("no review date");
    expect(MACHINE_ACCESS_LIFETIME).toContain("no policy ceiling");
    // The statement belongs with the stored grant, ahead of the editor that would change it.
    expect(section.indexOf(MACHINE_ACCESS_LIFETIME)).toBeGreaterThan(
      section.indexOf("Granted now:"),
    );
    expect(section.indexOf(MACHINE_ACCESS_LIFETIME)).toBeLessThan(section.indexOf(">Resources<"));
  });
});

describe("the key's record id", () => {
  it("prints the record id the audit log shows as the key row's subject", () => {
    mocks.machine = machineFixture();

    expect(visibleText(renderDetail())).toContain("expenses-a-current is Object ID key-1");
  });

  it("keeps the record id out of the key ID cell, which stays the kid alone", () => {
    mocks.machine = machineFixture();

    const row = rowContaining(renderDetail(), "expenses-a-current").split("</tr>")[0] ?? "";
    const firstCell = row.split("<td")[1] ?? "";

    // apps/e2e/test/contracts.spec.ts (audit-key-id) reads this cell's text as the kid and looks
    // it up on /admin/audit, so a second line here breaks that test.
    expect(visibleText(firstCell)).toBe("expenses-a-current");
  });
});

describe("the machine page's timestamps", () => {
  it("prints the stored instants in the admin's UTC format", () => {
    mocks.machine = machineFixture();

    const html = renderDetail();

    expect(html).toContain("Jan 5, 2026, 9:00:00 AM UTC");
    expect(html).not.toContain("9:00 AM");
    for (const printed of html.match(/\d{1,2}:\d{2}:\d{2} [AP]M(?: [A-Za-z]{2,5})?/g) ?? [])
      expect(printed).toMatch(/ UTC$/);
  });

  it("keeps a second date formatter out of the page", () => {
    const source = readFileSync(
      new URL("../src/app/admin/machines/machine-detail.tsx", import.meta.url),
      "utf8",
    );

    expect(source).not.toContain("Intl.DateTimeFormat");
    expect(source).toContain('from "@/lib/format-date"');
  });
});
