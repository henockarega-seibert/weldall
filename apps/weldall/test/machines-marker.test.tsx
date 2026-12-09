import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AssignmentsTable } from "../src/app/admin/assignments/assignments-table";
import { MachinesTable } from "../src/app/admin/machines/machines-table";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.useQuery }));
vi.mock("@/trpc/react", () => {
  const queryOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        assignments: { list: { queryOptions } },
        machineClients: { list: { queryOptions } },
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

function machineRow(overrides: { id: string; clientId: string; name: string }) {
  return {
    enabled: true,
    deactivatedAt: null,
    version: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    management: { type: "manual" },
    keys: [
      {
        id: "key-1",
        kid: "kid-1",
        publicJwk: { kty: "EC", crv: "P-256", x: "x", y: "y" },
        thumbprint: "thumbprint-1",
        revokedAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    access: { resourceIds: ["resource-1"], resources: [], scopeIds: [], scopes: [] },
    ...overrides,
  };
}

function renderMachines(machines: unknown[]) {
  mocks.useQuery.mockReturnValue({ data: machines, isPending: false, error: null });
  return renderToStaticMarkup(<MachinesTable />);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useQuery.mockReturnValue(emptyAssignments);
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
