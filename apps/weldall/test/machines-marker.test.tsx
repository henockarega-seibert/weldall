import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AssignmentsTable } from "../src/app/admin/assignments/assignments-table";
import { MachinesTable } from "../src/app/admin/machines/machines-table";
import { StatusBadge as ConnectorsStatusBadge } from "../src/app/_components/status-badge";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.useQuery }));
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string) => ({ key });
  return {
    useTRPC: () => ({
      admin: {
        assignments: { list: { queryOptions: () => queryOptions("assignments") } },
        machineClients: { list: { queryOptions: () => queryOptions("machines") } },
        scopes: { options: { queryOptions: () => queryOptions("scopeOptions") } },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
// The real one portals into a chrome the table does not own, so a static render would drop it.
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: mocks.useQueryStates,
}));

const emptyAssignments = { data: { items: [], total: 0 }, isPending: false, error: null };
const emptyScopeOptions = { data: [], isPending: false, error: null };
let machinesResult: unknown = { data: [], isPending: false, error: null };
const noSearch = { q: "", page: 1, sort: [{ id: "email", desc: false }] };

/** The client the development seed registers, so its row is test data. */
const seedMachine = machineRow({
  id: "machine-seed",
  clientId: "dev-expenses-reader",
  name: "Development expenses reader",
});

/** A client an administrator registered, so its row describes production data. */
const registeredMachine = machineRow({
  id: "machine-real",
  clientId: "build-runner",
  name: "Build runner",
});

function machineRow(overrides: {
  id: string;
  clientId: string;
  name: string;
  enabled?: boolean;
  keys?: MachineKeyRow[];
}) {
  const { enabled = true, keys = [activeKey()], ...rest } = overrides;
  return {
    enabled,
    deactivatedAt: null,
    version: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    management: { type: "manual" },
    keys,
    access: { resourceIds: ["resource-1"], resources: [], scopeIds: [], scopes: [] },
    ...rest,
  };
}

type MachineKeyRow = ReturnType<typeof activeKey>;

/** The key a client authenticates with. A revoked one stays listed but grants nothing. */
function activeKey() {
  return {
    id: "key-1",
    kid: "kid-1",
    publicJwk: { kty: "EC", crv: "P-256", x: "x", y: "y" },
    thumbprint: "thumbprint-1",
    revokedAt: null as string | null,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

function renderMachines(machines: unknown[]) {
  machinesResult = { data: machines, isPending: false, error: null };
  return renderToStaticMarkup(<MachinesTable />);
}

beforeEach(() => {
  vi.clearAllMocks();
  machinesResult = { data: [], isPending: false, error: null };
  // Each table asks for its own query, so the key is what tells the mocked results apart.
  mocks.useQuery.mockImplementation((options: { key?: string }) => {
    if (options.key === "machines") return machinesResult;
    if (options.key === "scopeOptions") return emptyScopeOptions;
    return emptyAssignments;
  });
  mocks.useQueryStates.mockReturnValue([noSearch, vi.fn()]);
});

describe("assignments filter copy", () => {
  it("names the field by the email it searches", () => {
    const html = renderToStaticMarkup(<AssignmentsTable />);

    expect(labelText(html)).toBe("Find by email");
    expect(inputAttribute(html, "placeholder")).toBe("Find by email…");
    // The label no longer promises a scope search the field cannot do.
    expect(html).not.toContain("Find scope assignments");
  });
});

describe("machine status badge", () => {
  it("states a missing credential in the connections legend's words, with its glyph", () => {
    const html = renderMachines([
      machineRow({
        id: "machine-nokey",
        clientId: "no-usable-key",
        name: "No usable key",
        // A revoked key stays listed, so the row has to read the revocation to know it is unusable.
        keys: [{ ...activeKey(), revokedAt: "2026-01-03T00:00:00.000Z" }],
      }),
    ]);
    const row = rowContaining(html, "No usable key");

    // The legend's phrase, not a bare "Disabled" that also covers a switched-off client.
    expect(visibleText(row)).toContain("Disabled — credential missing");
    expect(visibleText(row)).not.toContain("Deactivated");
    // The glyph carries the state for a reader who cannot see the colour.
    expect(row).toContain('data-shape="alert"');
    expect(row).toContain('aria-hidden="true"');
  });

  it("uses the shared off word and glyph for a client an administrator switched off", () => {
    const html = renderMachines([
      machineRow({
        id: "machine-off",
        clientId: "switched-off",
        name: "Retired runner",
        enabled: false,
      }),
    ]);
    const row = rowContaining(html, "Retired runner");

    expect(row).toContain('data-status="disabled"');
    expect(row).toContain('data-shape="off"');
    expect(visibleText(row)).toContain("Disabled");
    expect(visibleText(row)).toContain("Switched off by an administrator.");
  });

  it("renders the state through the badge the other admin tables render", () => {
    const html = renderMachines([
      registeredMachine,
      { ...registeredMachine, id: "m-off", clientId: "off", name: "Off runner", enabled: false },
    ]);

    // Byte-identical markup is what "one badge component" means: the connectors pages reach the
    // same component through their own input shape, so a state cannot drift between the tables.
    expect(rowContaining(html, "Build runner")).toContain(
      renderToStaticMarkup(<ConnectorsStatusBadge state="enabled" />),
    );
    expect(rowContaining(html, "Off runner")).toContain(
      renderToStaticMarkup(
        <ConnectorsStatusBadge state="disabled" reason="Switched off by an administrator." />,
      ),
    );
  });
});

describe("machine fixture marker", () => {
  it("marks the development seed row and leaves a registered row unmarked", () => {
    const html = renderMachines([seedMachine, registeredMachine]);

    const seedRow = rowContaining(html, "Development expenses reader");
    expect(seedRow).toContain('data-fixture="true"');
    expect(visibleText(seedRow)).toContain("Test data");
    // The marker sits in the cell that names the row, as on /admin/users and /admin/login-providers.
    expect(seedRow.split("<td")[1]).toContain('data-fixture="true"');

    const registeredRow = rowContaining(html, "Build runner");
    expect(registeredRow).not.toContain('data-fixture="true"');
    expect(visibleText(registeredRow)).not.toContain("Test data");
  });

  it("defines the marker once beside the rows that repeat it", () => {
    const html = renderMachines([seedMachine, registeredMachine]);

    const legend =
      html.split('aria-label="Machine row marker legend"')[1]?.split("<table")[0] ?? "";
    const legendText = visibleText(legend);

    expect(legend).toContain('role="group"');
    // One label: the marker's words are printed once, and the sentence beside it does not repeat them.
    expect(legendText).toContain("Test data");
    expect(legendText.match(/\bTest\b/g)).toHaveLength(1);
    expect(legend.match(/data-fixture="true"/g)).toHaveLength(1);
    // One definition sentence, printed once even though the marker repeats on the seed row.
    expect(legendText).toContain("fixture machine clients");
    expect(html.match(/Rows carrying this marker are fixture machine clients/g)).toHaveLength(1);
    // The rows keep the marker the legend explains: one seed row plus the legend itself.
    expect(html.match(/data-fixture="true"/g)).toHaveLength(2);
  });

  it("prints no legend when no row carries the marker", () => {
    const html = renderMachines([registeredMachine]);

    expect(html).not.toContain('aria-label="Machine row marker legend"');
    expect(html).not.toContain('data-fixture="true"');
  });
});

function rowContaining(html: string, text: string): string {
  const row = html.split("<tr").find((part) => part.includes(text));
  if (!row) throw new Error(`No table row names ${text}.`);
  return row;
}

function labelText(html: string): string {
  const inner = /<label[^>]*>([\s\S]*?)<\/label>/.exec(html)?.[1] ?? "";
  return inner
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function inputAttribute(html: string, name: string): string | undefined {
  const input = /<input[^>]*>/.exec(html)?.[0] ?? "";
  return new RegExp(`\\b${name}="([^"]*)"`).exec(input)?.[1];
}

function visibleText(html: string) {
  return [...html.matchAll(/>([^<>]+)</g)]
    .map((match) => match[1])
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
