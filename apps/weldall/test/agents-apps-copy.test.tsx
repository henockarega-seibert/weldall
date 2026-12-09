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
  it("says agents stay off until a resource publishes them, naming the switch exactly", async () => {
    const text = readableText(renderToStaticMarkup(await AgentsPage()));

    expect(text).toContain("No agents are published yet");
    expect(text).toContain("Agents stay off until a resource publishes them.");
    expect(text).toContain("“Discover agents from this resource”");
  });

  it("says apps stay off until a resource publishes them, naming the switch exactly", async () => {
    const text = readableText(renderToStaticMarkup(await AppsPage()));

    expect(text).toContain("No apps are published yet");
    expect(text).toContain("Apps stay off until a resource publishes them.");
    expect(text).toContain("“Discover apps from this resource”");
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
  it("names the agent switch and links the resource row that holds it", () => {
    const html = renderToStaticMarkup(<AdminAgentsPage />);
    const text = readableText(html);

    expect(text).toContain("Agents stay off until a resource publishes them.");
    expect(text).toContain("“Discover agents from this resource”");
    expect(html).toContain('href="/admin/resources"');
    expect(html).not.toContain("admin-resizable-table");
  });

  it("names the app switch and links the resource row that holds it", () => {
    const html = renderToStaticMarkup(<AdminAppsPage />);
    const text = readableText(html);

    expect(text).toContain("Apps stay off until a resource publishes them.");
    expect(text).toContain("“Discover apps from this resource”");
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

      expect(text, name).toMatch(/(Agents|Apps) stay off until a resource publishes them\./u);
      expect(text, name).toMatch(/“Discover (agents|apps) from this resource”/u);
      expect(text, name).not.toContain("were discovered");
    }
  });

  it("quotes the control label the resource page renders", () => {
    const source = readFileSync(
      new URL("../src/app/admin/resources/resource-detail.tsx", import.meta.url),
      "utf8",
    );

    expect(source).toContain('label="Discover agents from this resource"');
    expect(source).toContain('label="Discover apps from this resource"');
  });
});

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
