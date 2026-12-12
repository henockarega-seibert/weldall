import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AssignmentsTable,
  assignmentResultCountText,
  assignmentScopeHref,
  assignmentScopeResultText,
  filterAssignmentsByScope,
  resolveScopeFilter,
} from "../src/app/admin/assignments/assignments-table";
import { ScopeBadges } from "../src/app/admin/assignments/scope-badges";
import { sortScopeKeys } from "../src/app/admin/assignments/sort-scope-keys";
import AdminNotFound from "../src/app/admin/not-found";
import { MachinesTable, machineResultCountText } from "../src/app/admin/machines/machines-table";
import { ScopesTable } from "../src/app/admin/scopes/scopes-table";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.useQuery,
  useMutation: () => ({
    error: null,
    isPending: false,
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    reset: vi.fn(),
  }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
// Each table asks for its own query, so the key is what tells the mocked results apart.
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string) => ({ key });
  const mutationOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        assignments: { list: { queryOptions: () => queryOptions("assignments") } },
        machineClients: { list: { queryOptions: () => queryOptions("machines") } },
        scopes: {
          list: { queryOptions: () => queryOptions("scopes") },
          delete: { mutationOptions },
        },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/unknown",
  useRouter: () => ({ push: vi.fn() }),
}));
// The real action row portals into the page header, which no static render has; keep its children.
vi.mock("../src/app/_components/herocrumbs", () => ({
  adminRouteTitle: (path: string) => (path.startsWith("/admin/assignments") ? "Assignments" : null),
  HerocrumbsActions: ({ children }: { children: ReactNode }) =>
    createElement("div", null, children),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: mocks.useQueryStates,
}));

const emptyAssignments = { data: { items: [], total: 0 }, isPending: false, error: null };
const emptyScopes = { data: { items: [], total: 0 }, isPending: false, error: null };
const emptyMachines = { data: [], isPending: false, error: null };
const noSearch = { q: "", page: 1, sort: [{ id: "email", desc: false }] };
const noScopeSearch = { q: "", page: 1, sort: [{ id: "key", desc: false }] };
// The deployment's scope catalog: the whitelist `?scope=` is checked against.
const scopeCatalog = [
  { id: "scope-1", key: "expenses:read", description: "Read expenses", isSystem: false },
  { id: "scope-2", key: "weldall:statistics", description: "See statistics", isSystem: true },
];
const ada = {
  id: "assignment-1",
  email: "ada@example.com",
  scopes: ["expenses:read", "weldall:login"],
  version: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  management: { type: "manual" },
};
const bob = {
  ...ada,
  id: "assignment-2",
  email: "bob@example.com",
  scopes: ["weldall:login"],
};
const statisticsScope = {
  ...scopeCatalog[1],
  version: 1,
  assignmentCount: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  management: { type: "manual" },
};

type QueryResults = {
  assignments: unknown;
  machines: unknown;
  scopes: unknown;
};
const defaultResults: QueryResults = {
  assignments: emptyAssignments,
  machines: emptyMachines,
  scopes: emptyScopes,
};
let results: QueryResults = defaultResults;

/** Set the mocked result for one query; the others keep their empty defaults. */
function setResults(next: Partial<QueryResults>) {
  results = { ...defaultResults, ...next };
}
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
  results = defaultResults;
  mocks.useQuery.mockImplementation((options: { key: keyof QueryResults }) => results[options.key]);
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
    expect(region("aria-label")).toBe("Scope assignments, scrollable");
    expect(region("tabindex")).toBe("0");
    expect(html.match(/role="region"/g)).toHaveLength(1);
    expect(html).toMatch(/<table[^>]*aria-label="Scope assignments"/);
    expect(html).not.toContain('role="group"');
  });

  it("makes the machines table a named region keyboard users can scroll", () => {
    setResults({ machines: { data: [machine], isPending: false, error: null } });

    const html = renderToStaticMarkup(createElement(MachinesTable));
    const region = regionAttributes(html);

    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("Machine clients, scrollable");
    expect(region("tabindex")).toBe("0");
    expect(html.match(/role="region"/g)).toHaveLength(1);
    expect(html).toMatch(/<table[^>]*aria-label="Machine clients"/);
    expect(html).not.toContain('role="group"');
  });

  it("announces the assignment count in a polite live region", () => {
    setResults({ assignments: { data: { items: [], total: 12 }, isPending: false, error: null } });

    const html = renderToStaticMarkup(createElement(AssignmentsTable));

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("12 scope assignments in total.");
  });

  it("re-announces the assignment count as matching the active search", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noSearch, q: "ada" }, vi.fn()]);
    setResults({ assignments: { data: { items: [], total: 3 }, isPending: false, error: null } });

    const html = renderToStaticMarkup(createElement(AssignmentsTable));

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("3 scope assignments match this search.");
    expect(html).not.toContain("3 scope assignments in total.");
  });

  it("announces the machine count in a polite live region", () => {
    setResults({
      machines: { data: [machine, { ...machine, id: "machine-2" }], isPending: false, error: null },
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
    setResults({ machines: { data: [machine], isPending: false, error: null } });

    const cells = headerCells(renderToStaticMarkup(createElement(MachinesTable)));

    expect(cells.map((cell) => cell.attribute("scope"))).toEqual(Array(9).fill("col"));
    expect(cells.map((cell) => cell.attribute("aria-label"))).toEqual([
      "Name",
      "Client ID",
      "Status",
      "Created",
      "Created by",
      "Last token issued",
      "Active keys",
      "Resources",
      "Scopes",
    ]);
    expect(cells.map((cell) => cell.attribute("aria-sort"))).toEqual(Array(9).fill(undefined));
    expect(cells.every((cell) => !cell.content.includes("<button"))).toBe(true);
  });
});

describe("assignments scope filter", () => {
  it("builds the filtered list URL both scope surfaces link to", () => {
    expect(assignmentScopeHref("weldall:statistics")).toBe(
      "/admin/assignments?scope=weldall:statistics",
    );
  });

  it("keeps a scope key no scope defines so the page can quote it back", () => {
    expect(resolveScopeFilter("expenses:read")).toBe("expenses:read");
    expect(resolveScopeFilter("weldall:nope")).toBe("weldall:nope");
    expect(resolveScopeFilter("  ")).toBeNull();
    expect(resolveScopeFilter("")).toBeNull();
    expect(resolveScopeFilter(null)).toBeNull();
    expect(resolveScopeFilter(undefined)).toBeNull();
  });

  it("filters the loaded page by scope without mutating it", () => {
    const assignments = [ada, bob];

    expect(filterAssignmentsByScope(assignments, "expenses:read")).toEqual([ada]);
    expect(filterAssignmentsByScope(assignments, null)).toBe(assignments);
    expect(assignments).toHaveLength(2);
  });

  it("counts the holders against the whole deployment grammatically for one and many", () => {
    expect(assignmentScopeResultText(1, 3, "expenses:read")).toBe(
      "1 of 3 scope assignments that hold expenses:read.",
    );
    expect(assignmentScopeResultText(2, 3, "expenses:read")).toBe(
      "2 of 3 scope assignments that hold expenses:read.",
    );
    expect(assignmentScopeResultText(1, 1, "expenses:read")).toBe(
      "1 of 1 scope assignment that holds expenses:read.",
    );
    expect(assignmentScopeResultText(0, 1, "weldall:nope")).toBe(
      "0 of 1 scope assignment that holds weldall:nope.",
    );
    expect(assignmentScopeResultText(0, 3, "weldall:nope")).toBe(
      "0 of 3 scope assignments that hold weldall:nope.",
    );
  });

  it("renders only the holders of the scope the URL names", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noSearch, scope: "expenses:read" }, vi.fn()]);
    setResults({
      assignments: { data: { items: [ada, bob], total: 2 }, isPending: false, error: null },
    });

    const html = renderToStaticMarkup(createElement(AssignmentsTable));

    expect(html).toContain("ada@example.com");
    expect(html).not.toContain("bob@example.com");
    expect(html).toContain("1 of 2 scope assignments that hold expenses:read.");
    expect(html).toContain("Clear scope filter");
  });

  it("quotes a scope key no scope defines and renders no holder", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noSearch, scope: "weldall:nope" }, vi.fn()]);
    setResults({
      assignments: { data: { items: [ada, bob], total: 2 }, isPending: false, error: null },
    });

    const html = renderToStaticMarkup(createElement(AssignmentsTable));

    expect(html).toContain("0 of 2 scope assignments that hold weldall:nope.");
    expect(html).toContain("No scope assignments hold weldall:nope.");
    expect(html).toContain("Clear scope filter");
    expect(html).not.toContain("ada@example.com");
    expect(html).not.toContain("bob@example.com");
    expect(html).not.toContain("2 scope assignments in total.");
  });

  it("opens the holder count on /admin/scopes from a control that names the holders", () => {
    mocks.useQueryStates.mockReturnValue([noScopeSearch, vi.fn()]);
    setResults({
      scopes: { data: { items: [statisticsScope], total: 1 }, isPending: false, error: null },
    });

    const html = renderToStaticMarkup(createElement(ScopesTable));
    const label = 'aria-label="Show the 1 holder of weldall:statistics"';
    const cellStart = html.lastIndexOf("<button ", html.indexOf(label));
    const cell = html.slice(cellStart, html.indexOf("</button>", cellStart));

    // The count is a holder count now, so it opens the holder list instead of linking
    // to the assignment list; that list is one of the links inside the opened dialog.
    expect(cell).toContain(label);
    expect(cell).toContain('type="button"');
    expect(cell).toContain(">1</span>");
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

describe("admin not-found boundary", () => {
  it("keeps a missing admin object in admin chrome with a way back", () => {
    // The boundary sits at app/admin, so Next renders it inside app/admin/layout.tsx.
    const html = renderToStaticMarkup(createElement(AdminNotFound));

    expect(html).toContain("Page not found");
    expect(html).toContain("Back to overview");
    expect(html).toContain('href="/admin"');
    expect(html).not.toContain("Back to skills");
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
