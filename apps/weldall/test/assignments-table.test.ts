import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AssignmentsTable,
  assignmentResultCountText,
} from "../src/app/admin/assignments/assignments-table";
import { ScopeBadges } from "../src/app/admin/assignments/scope-badges";
import { sortScopeKeys } from "../src/app/admin/assignments/sort-scope-keys";
import { MachinesTable, machineResultCountText } from "../src/app/admin/machines/machines-table";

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
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: mocks.useQueryStates,
}));

const emptyAssignments = { data: { items: [], total: 0 }, isPending: false, error: null };
const noSearch = { q: "", page: 1, sort: [{ id: "email", desc: false }] };
const machine = {
  id: "machine-1",
  clientId: "build-runner",
  name: "Build runner",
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
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useQuery.mockReturnValue(emptyAssignments);
  mocks.useQueryStates.mockReturnValue([noSearch, vi.fn()]);
});

describe("assignment scope badges", () => {
  it("renders scope keys alphabetically without mutating the assignment data", () => {
    const scopes = ["weldall:administer", "expenses:read", "accounts:read"];

    const html = renderToStaticMarkup(createElement(ScopeBadges, { scopes }));

    expect(extractBadgeLabels(html)).toEqual([
      "accounts:read",
      "expenses:read",
      "weldall:administer",
    ]);
    expect(extractBadgeVariants(html)).toEqual(["neutral", "neutral", "purple"]);
    expect(scopes).toEqual(["weldall:administer", "expenses:read", "accounts:read"]);
  });

  it("sorts scope keys without mutating the assignment data", () => {
    const scopes = ["weldall:administer", "expenses:read", "accounts:read"];

    expect(sortScopeKeys(scopes)).toEqual(["accounts:read", "expenses:read", "weldall:administer"]);
    expect(scopes).toEqual(["weldall:administer", "expenses:read", "accounts:read"]);
  });
});

function extractBadgeLabels(html: string): string[] {
  return [...html.matchAll(/data-variant="[^"]+">([^<]+)<\/span>/g)].map((match) => match[1]);
}

function extractBadgeVariants(html: string): string[] {
  return [...html.matchAll(/data-variant="([^"]+)"/g)].map((match) => match[1]);
}

describe("assignments and machines table wrapper", () => {
  it("makes the assignments table a named region keyboard users can scroll", () => {
    const html = renderToStaticMarkup(createElement(AssignmentsTable));
    const region = regionAttributes(html);

    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("Scope assignments");
    expect(region("tabindex")).toBe("0");
    expect(html.match(/role="region"/g)).toHaveLength(1);
    expect(html).toMatch(/<table[^>]*aria-label="Scope assignments"/);
    expect(html).not.toContain('role="group"');
  });

  it("makes the machines table a named region keyboard users can scroll", () => {
    mocks.useQuery.mockReturnValue({ data: [machine], isPending: false, error: null });

    const html = renderToStaticMarkup(createElement(MachinesTable));
    const region = regionAttributes(html);

    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("Machine clients");
    expect(region("tabindex")).toBe("0");
    expect(html.match(/role="region"/g)).toHaveLength(1);
    expect(html).toMatch(/<table[^>]*aria-label="Machine clients"/);
    expect(html).not.toContain('role="group"');
  });

  it("announces the assignment count in a polite live region", () => {
    mocks.useQuery.mockReturnValue({
      data: { items: [], total: 12 },
      isPending: false,
      error: null,
    });

    const html = renderToStaticMarkup(createElement(AssignmentsTable));

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("12 scope assignments in total.");
  });

  it("re-announces the assignment count as matching the active search", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noSearch, q: "ada" }, vi.fn()]);
    mocks.useQuery.mockReturnValue({
      data: { items: [], total: 3 },
      isPending: false,
      error: null,
    });

    const html = renderToStaticMarkup(createElement(AssignmentsTable));

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("3 scope assignments match this search.");
    expect(html).not.toContain("3 scope assignments in total.");
  });

  it("announces the machine count in a polite live region", () => {
    mocks.useQuery.mockReturnValue({
      data: [machine, { ...machine, id: "machine-2" }],
      isPending: false,
      error: null,
    });

    const html = renderToStaticMarkup(createElement(MachinesTable));

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("2 machine clients in total.");
  });

  it("keeps the assignments column headers and their sort state", () => {
    const cells = headerCells(renderToStaticMarkup(createElement(AssignmentsTable)));

    expect(cells.map((cell) => cell.attribute("scope"))).toEqual(["col", "col", "col"]);
    expect(cells.map((cell) => cell.attribute("aria-label"))).toEqual([
      "Email",
      "Scopes",
      "Updated",
    ]);
    expect(at(cells, 0).attribute("aria-sort")).toBe("ascending");
    expect(at(cells, 1).attribute("aria-sort")).toBeUndefined();
    expect(at(cells, 0).content).toContain("<button");
    expect(at(cells, 1).content).not.toContain("<button");
  });

  it("follows the sort direction the table state carries", () => {
    mocks.useQueryStates.mockReturnValue([
      { ...noSearch, sort: [{ id: "email", desc: true }] },
      vi.fn(),
    ]);

    const cells = headerCells(renderToStaticMarkup(createElement(AssignmentsTable)));

    expect(at(cells, 0).attribute("aria-sort")).toBe("descending");
    expect(at(cells, 0).accessibleText).toBe("Email");
  });

  it("keeps the machines column headers and their unsorted state", () => {
    mocks.useQuery.mockReturnValue({ data: [machine], isPending: false, error: null });

    const cells = headerCells(renderToStaticMarkup(createElement(MachinesTable)));

    expect(cells.map((cell) => cell.attribute("scope"))).toEqual(Array(6).fill("col"));
    expect(cells.map((cell) => cell.attribute("aria-label"))).toEqual([
      "Name",
      "Client ID",
      "Status",
      "Active keys",
      "Resources",
      "Scopes",
    ]);
    expect(cells.map((cell) => cell.attribute("aria-sort"))).toEqual(Array(6).fill(undefined));
    expect(cells.every((cell) => !cell.content.includes("<button"))).toBe(true);
  });
});

describe("table result count copy", () => {
  it("counts assignments with the right singular and plural", () => {
    expect(assignmentResultCountText(0, false)).toBe("0 scope assignments in total.");
    expect(assignmentResultCountText(1, false)).toBe("1 scope assignment in total.");
    expect(assignmentResultCountText(12, false)).toBe("12 scope assignments in total.");
    expect(assignmentResultCountText(0, true)).toBe("0 scope assignments match this search.");
    expect(assignmentResultCountText(1, true)).toBe("1 scope assignment matches this search.");
    expect(assignmentResultCountText(3, true)).toBe("3 scope assignments match this search.");
  });

  it("counts machines with the right singular and plural", () => {
    expect(machineResultCountText(0, false)).toBe("0 machine clients in total.");
    expect(machineResultCountText(1, false)).toBe("1 machine client in total.");
    expect(machineResultCountText(2, false)).toBe("2 machine clients in total.");
    expect(machineResultCountText(0, true)).toBe("0 machine clients match this search.");
    expect(machineResultCountText(1, true)).toBe("1 machine client matches this search.");
    expect(machineResultCountText(2, true)).toBe("2 machine clients match this search.");
  });
});

type HeaderCell = {
  attribute: (name: string) => string | undefined;
  content: string;
  accessibleText: string;
};

function headerCells(html: string): HeaderCell[] {
  return [...html.matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th>/g)].map((match) => {
    const content = match[2] ?? "";
    return {
      attribute: attributeReader(match[1] ?? ""),
      content,
      accessibleText: accessibleText(content),
    };
  });
}

function attributeReader(attributes: string) {
  return (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1];
}

function regionAttributes(html: string) {
  const attributes = [...html.matchAll(/<div\b([^>]*)>/g)]
    .map((match) => match[1] ?? "")
    .find((candidate) => candidate.includes('role="region"'));
  if (attributes === undefined) throw new Error("no table region");
  return attributeReader(attributes);
}

function accessibleText(html: string) {
  return html
    .replace(/<span[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/span>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function at(cells: HeaderCell[], index: number) {
  const found = cells[index];
  if (found === undefined) throw new Error(`no header cell at index ${index}`);
  return found;
}
