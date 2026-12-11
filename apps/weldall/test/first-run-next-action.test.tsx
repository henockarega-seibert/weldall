import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VisibleSkill } from "../src/server/skills/service";

const mocks = vi.hoisted(() => ({
  pathname: { current: "/skills" },
  listVisibleSkills: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: () => mocks.pathname.current,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: "light", toggleMode: vi.fn() }),
}));
vi.mock("../src/lib/auth-client", () => ({
  authClient: {
    signOut: vi.fn(),
    useSession: () => ({ data: { user: { email: "sam@example.com" } } }),
  },
}));
// The account menu's avatar and popover render nothing server-side; the navigation is what this
// file reads.
vi.mock("@astryxdesign/core/Avatar", () => ({ Avatar: () => null }));
vi.mock("@astryxdesign/core/DropdownMenu", () => ({ DropdownMenu: () => null }));
vi.mock("../src/app/_components/directory-primitive-search", () => ({
  DirectoryPrimitiveSearch: () => null,
}));
// The guide's shell resolves a session this static render has none for.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => (
    <div className="public-page">
      <main className="public-page-main">{children}</main>
    </div>
  ),
}));
vi.mock("../src/server/admin/service", () => ({ isAdminEmail: async () => false }));
vi.mock("../src/server/auth/auth", () => ({
  auth: {
    api: { getSession: async () => ({ user: { id: "user-1", email: "sam@example.com" } }) },
  },
}));
vi.mock("../src/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("../src/server/skills/appearance-icons", () => ({
  resolveLucideIconNode: async () => null,
}));
vi.mock("../src/server/skills/brand-icons", () => ({ resolveBrandIcon: () => null }));
vi.mock("../src/server/skills/catalogs", () => ({ refreshDueCatalogs: async () => {} }));
vi.mock("../src/server/skills/retrieval-metrics", () => ({
  getSkillRetrievalCountsBySlugs: async () => ({}),
}));
vi.mock("../src/server/skills/service", () => ({ listVisibleSkills: mocks.listVisibleSkills }));
vi.mock("../src/server/agents/service", () => ({
  agentsOffered: async () => false,
  listVisibleAgents: async () => ({ items: [], total: 0 }),
}));
vi.mock("../src/server/apps/service", () => ({
  appsOffered: async () => false,
  listVisibleApps: async () => ({ items: [], total: 0 }),
  ownerLabel: () => "",
  reviewDueSoon: () => false,
}));
vi.mock("../src/server/statistics/access", () => ({ canViewStatistics: async () => false }));

import { DirectoryHeader, type BrowseFlags } from "../src/app/_components/directory-header";
import InstallPage, { npmCommands } from "../src/app/install/page";
import SkillsPage from "../src/app/skills/page";

/** The address the navigation and the skills page both name as the install guide. */
const INSTALL_GUIDE = "/install";

const logoUrls = { light: "", dark: "" };

const skill: VisibleSkill = {
  slug: "invoice-triage",
  title: "Invoice triage",
  preview: "Sorts incoming invoices.",
  requiredScopes: [],
  visibility: "DEFAULT",
  available: true,
  missingScopes: [],
  updatedAt: "2026-01-02T00:00:00.000Z",
  source: { type: "admin" },
};

/** The skills grid reads its query from the URL, as it does in the browser. */
const withDirectoryQuery = (element: React.ReactElement) =>
  createElement(NuqsTestingAdapter, null, element);

const readableText = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** The markup from the element carrying `needle` to the close of its own tag name. */
function region(html: string, needle: string, tag = "div"): string {
  const at = html.indexOf(needle);
  expect(at, `no element carries ${needle}`).toBeGreaterThan(-1);
  return html.slice(at, html.indexOf(`</${tag}>`, at));
}

const header = (browse?: BrowseFlags) =>
  renderToStaticMarkup(
    <DirectoryHeader logoUrls={logoUrls} {...(browse ? { browse } : {})}>
      <span>account</span>
    </DirectoryHeader>,
  );

const headerNav = (html: string) => region(html, 'class="directory-nav max-md:hidden"');

const drawer = (html: string) => region(html, 'aria-label="Navigation"', "dialog");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pathname.current = "/skills";
  mocks.listVisibleSkills.mockResolvedValue({ items: [skill] });
});

describe("the install guide in the public navigation", () => {
  it("is in the header nav with and without the session's browse entries", () => {
    const signedOut = header();
    const signedIn = header({
      canViewStatistics: true,
      isAdmin: true,
      showAgents: true,
      showApps: true,
    });

    for (const [name, html] of [
      ["signed out", signedOut],
      ["signed in", signedIn],
    ] as const) {
      const nav = headerNav(html);
      expect(nav, name).toContain(`href="${INSTALL_GUIDE}"`);
      expect(nav, name).toContain('aria-label="Install the CLI"');
      // The drawer behind the phone's menu button reaches the same address.
      expect(drawer(html), name).toContain(`href="${INSTALL_GUIDE}"`);
    }
  });

  it("is marked current on the guide and not on a browse page", () => {
    mocks.pathname.current = INSTALL_GUIDE;
    expect(headerNav(header())).toContain('aria-current="page"');

    mocks.pathname.current = "/skills";
    expect(headerNav(header())).not.toContain('aria-current="page"');
  });
});

describe("the skills page states one next action", () => {
  it("names the install guide on the first screen, before the list", async () => {
    const html = renderToStaticMarkup(withDirectoryQuery(await SkillsPage()));
    const grid = html.indexOf('class="skill-directory-layout"');
    const action = html.indexOf("Next, install the Weldall CLI");

    expect(readableText(html), "the first screen states the next action in one sentence").toContain(
      "Next, install the Weldall CLI: the install guide has the install and login steps.",
    );

    // Above the directory, so a first-time reader meets it without scrolling past the list.
    expect(grid).toBeGreaterThan(-1);
    expect(action).toBeGreaterThan(-1);
    expect(action).toBeLessThan(grid);

    // The sentence's link is the address the page's own header carries.
    expect(html.slice(action, grid)).toContain(`href="${INSTALL_GUIDE}"`);
    expect(headerNav(html)).toContain(`href="${INSTALL_GUIDE}"`);
  });
});

describe("the guide the navigation names", () => {
  it("carries the install and login steps", () => {
    const html = renderToStaticMarkup(<InstallPage />);

    expect(readableText(html)).toContain("Install the Weldall CLI");
    expect(npmCommands).toContain("npm install --global @weldall/cli@latest");
    expect(npmCommands).toContain("weldall login");
    // An agent reads the same steps from the raw copy the page links.
    expect(html).toContain('href="/install.md"');
  });
});
