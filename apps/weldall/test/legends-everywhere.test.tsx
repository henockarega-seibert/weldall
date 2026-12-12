import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findResources: vi.fn(),
  page: {
    data: { items: [] as Record<string, unknown>[], total: 0 },
    error: null,
    isPending: false,
  },
  tableQuery: { page: 1, q: "", sort: [] as { id: string; desc: boolean }[] },
}));

vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() }),
  useQuery: (options: { kind?: string }) => {
    // The assignments column reads its own request; no answer keeps it from printing a scope set
    // the fixture rows do not hold.
    if (options.kind === "assignments") return { data: undefined, error: null, isPending: false };
    // The skills filter lists the resources that publish skills; no answer leaves only Manual.
    if (options.kind === "sources") return { data: [], error: null, isPending: false };
    return mocks.page;
  },
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      users: {
        list: { queryOptions: () => ({ kind: "users" }) },
        get: { queryOptions: () => ({ kind: "user" }) },
      },
      assignments: { list: { queryOptions: () => ({ kind: "assignments" }) } },
      scopes: {
        list: { queryOptions: () => ({ kind: "scopes" }) },
        options: { queryOptions: () => ({ kind: "scope-options" }) },
        create: { mutationOptions: () => ({}) },
        update: { mutationOptions: () => ({}) },
        delete: { mutationOptions: () => ({}) },
      },
      skills: {
        list: { queryOptions: () => ({ kind: "skills" }) },
        sources: { queryOptions: () => ({ kind: "sources" }) },
      },
      resources: { list: { queryOptions: () => ({ kind: "resources" }) } },
    },
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: () => "/admin",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: () => [mocks.tableQuery, vi.fn()],
}));
vi.mock("@astryxdesign/core/AlertDialog", () => ({ AlertDialog: () => null }));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
vi.mock("@/lib/auth-client", () => ({ authClient: { useSession: () => ({ data: null }) } }));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children?: ReactNode }) => <header>{children}</header>,
}));
vi.mock("@weldall/db", () => ({ db: { downstreamResource: { findMany: mocks.findResources } } }));
vi.mock("@/server/policy/resources", () => ({ effectiveScopesFor: async () => [] }));
vi.mock("@/server/auth/auth", () => ({
  auth: {
    api: { getSession: async () => ({ user: { id: "user-1", email: "reader@example.test" } }) },
  },
}));
vi.mock("@/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ dark: "", light: "" }),
}));
vi.mock("@/server/admin/service", () => ({
  isAdminEmail: async () => false,
  requireAdminUser: async () => ({ id: "user-1" }),
}));
vi.mock("@/server/statistics/access", () => ({ canViewStatistics: async () => false }));
vi.mock("@/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("@/server/apps/service", () => ({ appsOffered: async () => false }));

import ScopesPage from "../src/app/admin/scopes/page";
import { UsersTable } from "../src/app/admin/users/users-table";
import { SkillsTable } from "../src/app/admin/skills/skills-table";
import { ResourcesTable } from "../src/app/admin/resources/resources-table";
import ResourcesPage from "../src/app/resources/page";

const resource = {
  key: "crm",
  name: "Customer CRM",
  resourceIdentifier: "https://crm.seibert.localdev/api",
  scopes: [{ scope: { key: "crm:read", description: "Read customer records." } }],
};

const fixtureUser = {
  createdAt: "2026-01-02T00:00:00.000Z",
  email: "alice@example.com",
  emailVerified: true,
  id: "user-fixture",
  name: "Alice",
};

/** The sentence the marker needs on the page it appears on. */
const FIXTURE_SENTENCE =
  "A row marked Test is a fixture account: the development stack seeds it under example.com and signs it in through the development login provider.";

/** Text as a reader sees it: hidden sort glyphs dropped, tags removed, whitespace collapsed. */
function text(html: string): string {
  return html
    .replace(/<span[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/span>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** Every column header the table prints, in the order it prints them. */
function columnLabels(html: string): string[] {
  return [...html.matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th>/g)]
    .filter((match) => /scope="col"/.test(match[1] ?? ""))
    .map((match) => text(match[2] ?? ""));
}

/** The legend's terms, read from the shared disclosure the page renders. */
function legendTerms(html: string): string[] {
  const summaryAt = html.indexOf("What the columns mean");
  if (summaryAt < 0) throw new Error("no column legend on the page");
  const start = html.lastIndexOf("<details", summaryAt);
  const end = html.indexOf("</details>", summaryAt);
  return [...html.slice(start, end).matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>/g)].map((match) =>
    text(match[1] ?? ""),
  );
}

/** One entry per column: the legend's terms are the table's headers, in the same order. */
function expectLegendCoversEveryColumn(html: string) {
  const columns = columnLabels(html);
  expect(columns.length).toBeGreaterThan(0);
  // The shared disclosure, not a per-page copy of it.
  expect(html).toContain("What the columns mean");
  expect(legendTerms(html)).toEqual(columns);
}

beforeEach(() => {
  mocks.page = { data: { items: [], total: 0 }, error: null, isPending: false };
  mocks.findResources.mockReset().mockResolvedValue([resource]);
});

describe("S36: the users, resources and scopes tables carry the shared legend", () => {
  it("gives every users column one legend entry", () => {
    expectLegendCoversEveryColumn(renderToStaticMarkup(<UsersTable />));
  });

  it("gives every resources column one legend entry", async () => {
    expectLegendCoversEveryColumn(
      renderToStaticMarkup(await ResourcesPage({ searchParams: Promise.resolve({}) })),
    );
  });

  it("gives every scopes column one legend entry", async () => {
    expectLegendCoversEveryColumn(renderToStaticMarkup(await ScopesPage()));
  });
});

describe("S28+S69: the skills and admin resources tables carry the same legend", () => {
  it("defines Source and Catalog status on the skills table", () => {
    const html = renderToStaticMarkup(<SkillsTable />);

    expectLegendCoversEveryColumn(html);
    expect(legendTerms(html)).toEqual(
      expect.arrayContaining(["Source", "Catalog status", "Required scopes"]),
    );
  });

  it("defines the three discovery columns on the admin resources table", () => {
    const html = renderToStaticMarkup(<ResourcesTable />);

    expectLegendCoversEveryColumn(html);
    expect(legendTerms(html)).toEqual(
      expect.arrayContaining(["Skill discovery", "Agent discovery", "App discovery"]),
    );
  });
});

describe("S14: the fixture marker is defined in visible text", () => {
  it("prints the definition as readable text, so no tooltip is needed to reach it", () => {
    mocks.page = { data: { items: [fixtureUser], total: 1 }, error: null, isPending: false };

    const html = renderToStaticMarkup(<UsersTable />);
    // The row prints the marker the sentence explains.
    expect(text(html)).toContain("Test");
    // Every title attribute removed: a definition that lived in one disappears with them.
    expect(text(html.replace(/\btitle="[^"]*"/g, ""))).toContain(FIXTURE_SENTENCE);
    expect(html.match(/A row marked Test is a fixture account/g)).toHaveLength(1);
  });

  it("prints no fixture definition on a page where no row carries the marker", () => {
    const html = renderToStaticMarkup(<UsersTable />);

    // The sentence is tied to the marker: a page that prints no marker carries no definition.
    expect(text(html)).not.toContain(FIXTURE_SENTENCE);
  });
});
