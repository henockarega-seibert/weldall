import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listVisibleAgents: vi.fn(),
  listVisibleApps: vi.fn(),
  findResources: vi.fn(),
  effectiveScopesFor: vi.fn(),
  getSession: vi.fn(),
  isAdminEmail: vi.fn(),
  canViewStatistics: vi.fn(),
  requireAdminUser: vi.fn(),
}));

// The pages are rendered whole, so only their data sources are replaced here: every assertion
// below is on the markup the page writes.
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined, isPending: false, error: null }),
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
  usePathname: () => "/resources",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@weldall/db", () => ({
  db: { downstreamResource: { findMany: mocks.findResources } },
}));
vi.mock("../src/server/admin/service", () => ({
  isAdminEmail: mocks.isAdminEmail,
  requireAdminUser: mocks.requireAdminUser,
}));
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
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("../src/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("../src/server/policy/resources", () => ({
  effectiveScopesFor: mocks.effectiveScopesFor,
}));
vi.mock("../src/server/skills/catalogs", () => ({ refreshDueCatalogs: async () => {} }));
vi.mock("../src/server/statistics/access", () => ({
  canViewStatistics: mocks.canViewStatistics,
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));

import AgentsPage from "../src/app/agents/page";
import AppsPage from "../src/app/apps/page";
import ResourcesPage from "../src/app/resources/page";
import { DirectoryListHeader } from "../src/app/_components/directory-header";

/**
 * The wrappers that each set their own size on the heading inside them. A page title that sits in
 * one of these reads at that wrapper's size instead of the design system's.
 */
const BESPOKE_TITLE_WRAPPERS = ["directory-table-heading", "skill-directory-results-heading"];

/**
 * A size set on the heading itself. `text-xl` is the hand-rolled section heading this replaced and
 * `capitalize` is the other bespoke page-title rule; both read at a size the heading component does
 * not set, so either one coming back is the regression.
 */
const HAND_ROLLED_SIZE = /text-(?:xs|sm|base|lg|xl|[2-9]xl|\[)|capitalize/u;

/** The class the design system's Heading renders, level included. */
const headingClass = (level: number) => `astryx-heading level-${level}`;

/** The opening tag of every heading a page renders, in document order. */
const headingTags = (html: string) => [...html.matchAll(/<h[1-6]\b[^>]*>/gu)].map(([tag]) => tag);

const headingsAt = (html: string, level: number) =>
  headingTags(html).filter((tag) => tag.startsWith(`<h${level}`));

const resources = [
  {
    key: "crm",
    name: "Customer CRM",
    resourceIdentifier: "https://crm.seibert.localdev/api",
    scopes: [{ scope: { key: "crm:read", description: "Read customer records." } }],
  },
];

/** The three public pages, each in the state its own page file owns the title in. */
const listPages = async () => ({
  agents: renderToStaticMarkup(await AgentsPage()),
  apps: renderToStaticMarkup(await AppsPage()),
  resources: renderToStaticMarkup(await ResourcesPage({ searchParams: Promise.resolve({}) })),
  // The detail section heading only exists once a resource is open.
  "resources (detail open)": renderToStaticMarkup(
    await ResourcesPage({ searchParams: Promise.resolve({ resource: "crm" }) }),
  ),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listVisibleAgents.mockResolvedValue({ items: [], total: 0 });
  mocks.listVisibleApps.mockResolvedValue({ items: [], total: 0 });
  mocks.findResources.mockResolvedValue(resources);
  mocks.effectiveScopesFor.mockResolvedValue([]);
  mocks.getSession.mockResolvedValue({ user: { id: "user-1", email: "sam@example.com" } });
  mocks.isAdminEmail.mockResolvedValue(false);
  mocks.canViewStatistics.mockResolvedValue(false);
  mocks.requireAdminUser.mockResolvedValue(undefined);
});

describe("one heading component", () => {
  it("sets every public page title from the shared heading component", async () => {
    for (const [name, html] of Object.entries(await listPages())) {
      const titles = headingsAt(html, 1);

      // One title per page, and it carries the design system's own heading class.
      expect(titles, name).toHaveLength(1);
      expect(titles[0], name).toContain(headingClass(1));
      // A title that also sets its own size is the bespoke page-title rule coming back.
      expect(titles[0], name).not.toMatch(HAND_ROLLED_SIZE);
    }
  });

  it("sets every section heading from the same component, with no hand-rolled size", async () => {
    for (const [name, html] of Object.entries(await listPages())) {
      for (const tag of headingTags(html)) {
        const level = Number(tag[2]);

        // Each heading names its own level in the class the component writes, so a hand-rolled
        // `text-xl` h2 reads as missing rather than as a second, private rule.
        expect(tag, `${name}: ${tag}`).toContain(headingClass(level));
        expect(tag, `${name}: ${tag}`).not.toMatch(HAND_ROLLED_SIZE);
      }
    }
  });

  it("leaves no page title inside a bespoke heading wrapper", async () => {
    for (const [name, html] of Object.entries(await listPages())) {
      for (const wrapper of BESPOKE_TITLE_WRAPPERS) {
        // The wrapper set the size on the h1 inside it, so a page title that still sits in one is
        // reading its size from a rule of its own rather than from the heading component.
        expect(html, name).not.toContain(`class="${wrapper}"`);
      }
    }
  });

  it("sets the scopes title from the shared list header without a bespoke wrapper", () => {
    // /scopes takes its title from this component rather than a page of its own.
    const html = renderToStaticMarkup(
      <DirectoryListHeader qualifier="You hold 2 of 5 scopes." title="Scopes">
        <p>rows</p>
      </DirectoryListHeader>,
    );

    const titles = headingsAt(html, 1);
    expect(titles).toHaveLength(1);
    expect(titles[0]).toContain(headingClass(1));
    expect(titles[0]).not.toMatch(HAND_ROLLED_SIZE);
    expect(html).not.toContain('class="directory-table-heading"');
  });

  it("sets the resource detail section heading from the same component", async () => {
    const html = renderToStaticMarkup(
      await ResourcesPage({ searchParams: Promise.resolve({ resource: "crm" }) }),
    );
    const sections = headingsAt(html, 2);

    expect(sections).toHaveLength(1);
    expect(sections[0]).toContain(headingClass(2));
    expect(sections[0]).not.toMatch(HAND_ROLLED_SIZE);
    // The detail's heading is the section heading: the page title above it stays the only level 1.
    expect(headingsAt(html, 1)).toHaveLength(1);
  });
});
