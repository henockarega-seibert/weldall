import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectors: [] as Record<string, unknown>[],
  scopes: [] as Record<string, unknown>[],
}));

vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      managed: {
        configuration: {
          queryOptions: () => ({ queryKey: ["configuration"] }),
          queryKey: () => [],
        },
        connections: { queryKey: () => [] },
        connection: { queryKey: () => [] },
        deleteConnector: { mutationOptions: () => ({}) },
      },
      scopes: {
        list: { queryOptions: () => ({ queryKey: ["scopes-list"] }) },
        options: { queryOptions: () => ({ queryKey: ["scope-options"] }) },
        create: { mutationOptions: () => ({}) },
        update: { mutationOptions: () => ({}) },
        delete: { mutationOptions: () => ({}) },
      },
    },
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: [string] }) => {
    if (queryKey[0] === "scopes-list") {
      return {
        data: { items: mocks.scopes, total: mocks.scopes.length },
        error: null,
        isPending: false,
      };
    }
    if (queryKey[0] === "configuration") {
      return { data: { connectors: mocks.connectors }, error: null, isPending: false };
    }
    return { data: [], error: null, isPending: false };
  },
  useMutation: () => ({
    isPending: false,
    mutate: vi.fn(),
    mutateAsync: vi.fn(async () => {}),
    reset: vi.fn(),
  }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: (fallback: unknown) => fallback }),
  parseAsInteger: { withDefault: (fallback: number) => fallback },
  parseAsString: { withDefault: (fallback: string) => fallback },
  useQueryStates: () => [{ page: 1, q: "", sort: [{ desc: false, id: "key" }] }, vi.fn()],
}));

import { ScopeDirectoryTable } from "../src/app/_components/directory-table";
import { ManagedConfiguration } from "../src/app/admin/connectors/configuration-page";
import { ScopesTable } from "../src/app/admin/scopes/scopes-table";

const systemScope = {
  assignmentCount: 1,
  createdAt: "2026-12-08T20:00:00.000Z",
  description: "Administer Weldall scopes and assignments.",
  id: "scope-system",
  isSystem: true,
  key: "weldall:administer",
  management: { type: "manual" },
  updatedAt: "2026-12-08T20:59:00.000Z",
  version: 1,
};
const appScope = {
  ...systemScope,
  assignmentCount: 3,
  description: "Read expenses.",
  id: "scope-app",
  isSystem: false,
  key: "expenses:read",
  version: 7,
};

const connector = {
  capabilities: ["http"],
  config: {
    enabled: true,
    envelopeProvider: "LOCAL_ENV",
    key: "workspace",
    name: "Google Workspace",
    provider: { allowedScopes: [], clientId: "client", defaultScopes: [] },
    requiredScopes: [],
    type: "google",
  },
  id: "connector-google",
  managed: false,
  secretConfigured: true,
  staticProvisioning: false,
  version: 1,
};

beforeEach(() => {
  mocks.connectors = [];
  mocks.scopes = [];
});

/** The `th[scope=row]` cells of every rendered row, in render order. */
function rowHeaders(html: string): string[] {
  return [...html.matchAll(/<th\b[^>]*scope="row"[^>]*>([\s\S]*?)<\/th>/g)].map(
    (match) => match[1] ?? "",
  );
}

/**
 * One count per row that renders data cells. A row is a body row when it carries a
 * `<td>`; the column headers and the empty state carry none.
 */
function rowHeaderCounts(html: string): number[] {
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((match) => match[1] ?? "")
    .filter((row) => /<td\b/.test(row))
    .map((row) => [...row.matchAll(/<th\b[^>]*scope="row"[^>]*>/g)].length);
}

describe("table row headers", () => {
  it("names each scopes row with one row header that keeps the edit control", () => {
    mocks.scopes = [systemScope, appScope];
    const html = renderToStaticMarkup(<ScopesTable />);
    expect(rowHeaderCounts(html)).toEqual([1, 1]);
    const headers = rowHeaders(html);
    expect(headers).toHaveLength(2);
    expect(headers[0]).toContain("weldall:administer");
    expect(headers[1]).toContain("expenses:read");
    // The row's own control stays inside the header cell.
    expect(headers[1]).toContain('aria-label="Edit expenses:read"');
  });

  it("names each connectors row with one row header that keeps the edit control", () => {
    mocks.connectors = [connector];
    const html = renderToStaticMarkup(<ManagedConfiguration />);
    expect(rowHeaderCounts(html)).toEqual([1]);
    const [header] = rowHeaders(html);
    expect(header).toContain("Google Workspace");
    expect(header).toContain('aria-label="Edit Google Workspace"');
  });

  it("names each public directory row with one row header", () => {
    const html = renderToStaticMarkup(
      <ScopeDirectoryTable
        scopes={[systemScope, appScope].map((scope) => ({
          description: scope.description,
          key: scope.key,
        }))}
        selectedKey={undefined}
      />,
    );
    expect(rowHeaderCounts(html)).toEqual([1, 1]);
    const headers = rowHeaders(html);
    expect(headers).toHaveLength(2);
    expect(headers[0]).toContain("<code");
    // Sorted by key, so expenses:read leads.
    expect(headers[0]).toContain("expenses:read");
    expect(headers[1]).toContain("weldall:administer");
  });
});
