import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  listVisibleAgents: vi.fn(),
  listVisibleApps: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.query,
  useMutation: () => ({ mutate: vi.fn(), isPending: false, reset: vi.fn(), error: null }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/trpc/react", () => {
  const queryOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: { agents: { list: { queryOptions } }, apps: { list: { queryOptions } } },
    }),
  };
});
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: () => [{ q: "", source: "", page: 1 }, vi.fn()],
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: () => "/agents",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
vi.mock("../src/server/admin/service", () => ({ isAdminEmail: () => false }));
vi.mock("../src/server/agents/service", () => ({
  listVisibleAgents: mocks.listVisibleAgents,
  agentsOffered: async () => false,
  sharedByLabel: () => "",
  agentContent: () => null,
}));
vi.mock("../src/server/apps/service", () => ({
  listVisibleApps: mocks.listVisibleApps,
  appsOffered: async () => false,
  ownerLabel: () => "",
  reviewDueSoon: () => false,
}));
vi.mock("../src/server/auth/auth", () => ({
  auth: { api: { getSession: async () => ({ user: { id: "user-1", email: "sam@example.com" } }) } },
}));
vi.mock("../src/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("../src/server/skills/catalogs", () => ({ refreshDueCatalogs: async () => {} }));
vi.mock("../src/server/statistics/access", () => ({ canViewStatistics: () => false }));

import AdminAgentsPage from "../src/app/admin/agents/page";
import AdminAppsPage from "../src/app/admin/apps/page";
import AgentsPage from "../src/app/agents/page";
import AppsPage from "../src/app/apps/page";

const agent = {
  id: "agent-1",
  name: "Invoice triage",
  description: "Sorts incoming invoices.",
  ownerId: "user-1",
  ownerName: "Sam Rivera",
  ownerEmail: "sam@example.com",
  scopes: [],
  revision: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  expiresAt: "2026-02-01T00:00:00.000Z",
  expired: false,
  resource: { id: "resource-1", key: "expenses", name: "Expenses" },
  catalogState: "fresh",
};

const emptyPage = { data: { items: [], total: 0 }, isPending: false, error: null };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockReturnValue(emptyPage);
  mocks.listVisibleAgents.mockResolvedValue({ items: [], total: 0 });
  mocks.listVisibleApps.mockResolvedValue({ items: [], total: 0 });
});

describe("public agents and apps empty states", () => {
  it("says agents stay off until an administrator flips the switch on the resource page", async () => {
    const text = readableText(renderToStaticMarkup(await AgentsPage()));

    expect(text).toContain("No agents are published yet");
    expect(text).toContain(
      "Agents stay off until an administrator turns on “Discover agents from this resource” on a resource’s page in Administration.",
    );
    expect(text).toContain(
      "Agents that resource publishes, and that you own or hold a permission for, then appear here.",
    );
  });

  it("says apps stay off until an administrator flips the switch on the resource page", async () => {
    const text = readableText(renderToStaticMarkup(await AppsPage()));

    expect(text).toContain("No apps are published yet");
    expect(text).toContain(
      "Apps stay off until an administrator turns on “Discover apps from this resource” on a resource’s page in Administration.",
    );
    expect(text).toContain(
      "Apps that resource publishes, and that you own or hold a permission for, then appear here.",
    );
  });

  it("sends no public reader to an admin page and keeps the old client-origin story out", async () => {
    for (const html of [
      renderToStaticMarkup(await AgentsPage()),
      renderToStaticMarkup(await AppsPage()),
    ]) {
      const text = readableText(html);

      expect(html).not.toContain('href="/admin');
      expect(text).not.toContain("made and shared in the client");
      expect(text).not.toContain("are shared with you");
    }
  });
});

describe("admin empty states", () => {
  it("walks the agent reader from the resource row to the switch on the resource page", () => {
    const html = renderToStaticMarkup(<AdminAgentsPage />);
    const text = readableText(html);

    expect(text).toContain(
      "Agents stay off until a resource publishes them. Open the resource from its row in Resources and turn on “Discover agents from this resource” on the resource page; every agent published that way is listed here.",
    );
    expect(html).toContain('href="/admin/resources"');
    expect(html).not.toContain("admin-resizable-table");
  });

  it("walks the app reader from the resource row to the switch on the resource page", () => {
    const html = renderToStaticMarkup(<AdminAppsPage />);
    const text = readableText(html);

    expect(text).toContain(
      "Apps stay off until a resource publishes them. Open the resource from its row in Resources and turn on “Discover apps from this resource” on the resource page; every app published that way is listed here.",
    );
    expect(html).toContain('href="/admin/resources"');
    expect(html).not.toContain("admin-resizable-table");
  });

  it("renders the table once a resource publishes an agent", () => {
    mocks.query.mockReturnValue({
      data: { items: [agent], total: 1 },
      isPending: false,
      error: null,
    });

    const html = renderToStaticMarkup(<AdminAgentsPage />);

    expect(html).toContain("admin-resizable-table");
    expect(readableText(html)).toContain("Invoice triage");
    expect(readableText(html)).not.toContain("Agents stay off until a resource publishes them.");
  });
});

describe("one origin story", () => {
  it("tells the resource-published story on all four pages", async () => {
    const pages: [string, string][] = [
      ["public agents", renderToStaticMarkup(await AgentsPage())],
      ["public apps", renderToStaticMarkup(await AppsPage())],
      ["admin agents", renderToStaticMarkup(<AdminAgentsPage />)],
      ["admin apps", renderToStaticMarkup(<AdminAppsPage />)],
    ];

    for (const [name, html] of pages) {
      const text = readableText(html);

      expect(text, name).toMatch(
        /(Agents|Apps) stay off until (a resource publishes them|an administrator turns on)/u,
      );
      expect(text, name).toMatch(/“Discover (agents|apps) from this resource”/u);
      expect(text, name).toMatch(/on (a resource’s|the resource) page/u);
      expect(text, name).not.toContain("were discovered");
    }
  });

  it("never sends a reader to a switch on a row, because no row renders one", async () => {
    const pages: [string, string][] = [
      ["public agents", renderToStaticMarkup(await AgentsPage())],
      ["public apps", renderToStaticMarkup(await AppsPage())],
      ["admin agents", renderToStaticMarkup(<AdminAgentsPage />)],
      ["admin apps", renderToStaticMarkup(<AdminAppsPage />)],
    ];

    for (const [name, html] of pages) {
      const text = readableText(html);

      expect(text, name).not.toContain("resource's row");
      expect(text, name).not.toContain("resource’s row");
    }
  });

  it("links every page that tells the reader to turn the switch on to the list that opens it", async () => {
    const pages: [string, string][] = [
      ["public agents", renderToStaticMarkup(await AgentsPage())],
      ["public apps", renderToStaticMarkup(await AppsPage())],
      ["admin agents", renderToStaticMarkup(<AdminAgentsPage />)],
      ["admin apps", renderToStaticMarkup(<AdminAppsPage />)],
    ];

    for (const [name, html] of pages) {
      if (!/\bturn on\b/u.test(readableText(html))) continue;
      expect(html, name).toContain('href="/admin/resources"');
    }
    // The two admin pages are the ones that instruct the reader, and both carry the link above.
    expect(readableText(pages[2][1])).toMatch(/\bturn on\b/u);
    expect(readableText(pages[3][1])).toMatch(/\bturn on\b/u);
  });
});

describe("the quoted control is the one the resource page renders", () => {
  it("takes both switch labels from the resource detail page, and from nowhere else", () => {
    const detail = source("../src/app/admin/resources/resource-detail.tsx");
    const list = source("../src/app/admin/resources/resources-table.tsx");

    expect(detail).toContain('label="Discover agents from this resource"');
    expect(detail).toContain('label="Discover apps from this resource"');
    expect(list).not.toContain("Discover agents from this resource");
    expect(list).not.toContain("Discover apps from this resource");
  });

  it("names the row action the resources list actually renders", () => {
    const list = source("../src/app/admin/resources/resources-table.tsx");

    expect(list).toContain('header: "Agent discovery"');
    expect(list).toContain('header: "App discovery"');
    expect(list).toContain("TableRowAction");
    expect(list).toContain("Open ${row.original.name}");
  });
});

/** The source of a file the copy claims something about. */
function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

/** Text as a reader sees it: tags removed, whitespace collapsed. */
function readableText(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
