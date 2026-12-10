import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  pathname: { current: "/skills" },
  mode: { current: "light" as "light" | "dark" },
  toggleMode: vi.fn(),
  menuItems: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname.current,
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: mocks.mode.current, toggleMode: mocks.toggleMode }),
}));
vi.mock("@astryxdesign/core/Avatar", () => ({ Avatar: () => null }));
// Capture the account menu's items instead of rendering a popover.
vi.mock("@astryxdesign/core/DropdownMenu", () => ({
  DropdownMenu: ({ items }: { items: MenuOption[] }) => {
    mocks.menuItems(items);
    return null;
  },
}));
vi.mock("../src/app/_components/directory-primitive-search", () => ({
  DirectoryPrimitiveSearch: () => null,
}));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));

import { metadata } from "../src/app/layout";
import {
  DIRECTORY_TITLE_ID,
  DirectoryHeader,
  DirectoryListHeader,
  MAIN_CONTENT_ID,
  prepareMainContent,
} from "../src/app/_components/directory-header";
import { DirectoryUserMenu } from "../src/app/_components/directory-user-menu";
import { ScopeDirectoryTable } from "../src/app/_components/directory-table";
import { AgentDirectory } from "../src/app/_components/agent-directory";
import { SkillDirectoryOrientation } from "../src/app/_components/skill-directory-orientation";

type MenuItem = { label: string; onClick?: () => void; isDisabled?: boolean };
type MenuOption = MenuItem | { type: "section"; title?: string; items: MenuItem[] };

const logoUrls = { light: "", dark: "" };

/** Every heading level a surface prints, in document order. */
const headingLevels = (html: string) =>
  [...html.matchAll(/<h([1-6])[\s>]/gu)].map((match) => Number(match[1]));

/** What the live region announces, so the filter count is read from the status and not the table. */
function statusText(html: string): string {
  const status = /<p[^>]*role="status"[^>]*>([^<]*)<\/p>/u.exec(html)?.[1];
  if (status === undefined) throw new Error("the list renders no status line");
  return status;
}

const scopeRows = [
  { key: "expenses:read", description: "Read expenses" },
  { key: "expenses:write", description: "Write expenses" },
];

const scopesList = (searchParams?: string) =>
  createElement(
    NuqsTestingAdapter,
    searchParams ? { searchParams } : null,
    <DirectoryListHeader qualifier="You hold 2 of 5 scopes." title="Scopes">
      <ScopeDirectoryTable scopes={scopeRows} selectedKey={undefined} />
    </DirectoryListHeader>,
  );

const withDirectoryQuery = (element: React.ReactElement) =>
  createElement(NuqsTestingAdapter, null, element);

const menuItems = (): MenuItem[] => {
  const items = (mocks.menuItems.mock.calls.at(-1)?.[0] ?? []) as MenuOption[];
  return items.flatMap((item) => ("items" in item ? item.items : [item]));
};

const renderUserMenu = (options: { showAgents?: boolean; showApps?: boolean } = {}) =>
  renderToStaticMarkup(
    <DirectoryUserMenu
      email="sam@example.com"
      isAdmin={false}
      canViewStatistics={false}
      {...options}
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pathname.current = "/skills";
  mocks.mode.current = "light";
});

describe("root metadata", () => {
  it("names the site and appends it to every page title", () => {
    expect(metadata.title).toEqual({ default: "Weldall", template: "%s: Weldall" });
  });
});

describe("public directory header", () => {
  it("offers a skip link before the header", () => {
    const html = renderToStaticMarkup(
      <DirectoryHeader logoUrls={logoUrls}>
        <span>menu</span>
      </DirectoryHeader>,
    );
    expect(html).toContain(`href="#${MAIN_CONTENT_ID}"`);
    expect(html).toContain("Skip to content");
    expect(html.indexOf("Skip to content")).toBeLessThan(html.indexOf("<header"));
  });

  it("makes the main landmark after the header the skip link target", () => {
    const main = { tagName: "MAIN", id: "", tabIndex: 0 };
    prepareMainContent({ nextElementSibling: main } as unknown as Element);
    expect(main).toEqual({ tagName: "MAIN", id: MAIN_CONTENT_ID, tabIndex: -1 });
  });

  it("leaves a sibling that is not the main landmark alone", () => {
    const aside = { tagName: "ASIDE", id: "", tabIndex: 0 };
    prepareMainContent({ nextElementSibling: aside } as unknown as Element);
    prepareMainContent(null);
    expect(aside).toEqual({ tagName: "ASIDE", id: "", tabIndex: 0 });
  });
});

describe("directory list header", () => {
  it("puts the heading, the qualifier and the list in one region, in that order", () => {
    const html = renderToStaticMarkup(
      <DirectoryListHeader qualifier="You hold 2 of 5 scopes." title="Scopes">
        <p>list</p>
      </DirectoryListHeader>,
    );

    // One heading, at the level a page title takes, and one region that takes its name from it.
    expect(headingLevels(html)).toEqual([1]);
    expect(html.match(/<section\b/gu) ?? []).toHaveLength(1);
    expect(html).toContain(`aria-labelledby="${DIRECTORY_TITLE_ID}"`);
    expect(html).toMatch(
      new RegExp(`<h1[^>]*id="${DIRECTORY_TITLE_ID}"[^>]*>Scopes</h1>`),
    );

    const heading = html.indexOf("<h1");
    const qualifier = html.indexOf("You hold 2 of 5 scopes.");
    const list = html.indexOf("<p>list</p>");

    // The qualifier is under the heading it belongs to, and the list follows the qualifier.
    expect(heading).toBeGreaterThan(-1);
    expect(heading).toBeLessThan(qualifier);
    expect(qualifier).toBeLessThan(list);
    expect(list).toBeLessThan(html.indexOf("</section>"));
  });

  it("reports the rows the table renders in a live status under the qualifier", () => {
    const html = renderToStaticMarkup(scopesList());

    // The count comes from the rows the table renders, so it cannot report a list the table lacks.
    expect(statusText(html)).toBe("2 scopes in total.");
    expect(html.indexOf("You hold 2 of 5 scopes.")).toBeLessThan(html.indexOf('role="status"'));
    expect(html.indexOf('role="status"')).toBeLessThan(html.indexOf("<table"));
  });

  it("reports what a search left behind", () => {
    const html = renderToStaticMarkup(scopesList("?q=expenses:write"));

    expect(statusText(html)).toBe("1 scope matches these filters.");
  });
});

describe("one list heading level", () => {
  // The three browse lists are rendered from their real components, so a surface that grows a
  // second title level or a second landmark fails here rather than in a capture.
  const surfaces = () => ({
    scopes: renderToStaticMarkup(scopesList()),
    skills: renderToStaticMarkup(
      withDirectoryQuery(
        <SkillDirectoryOrientation counts={{ total: 3, available: 2, locked: 1 }} skills={[]} />,
      ),
    ),
    agents: renderToStaticMarkup(withDirectoryQuery(<AgentDirectory agents={[]} />)),
  });

  it("opens each list with one level-1 heading", () => {
    for (const [name, html] of Object.entries(surfaces())) {
      expect(
        headingLevels(html).filter((level) => level === 1),
        name,
      ).toHaveLength(1);
      expect(headingLevels(html)[0], name).toBe(1);
    }
  });

  it("names one region per list", () => {
    const { scopes, skills, agents } = surfaces();

    // Each list sits in one region named for it, and that name is the one the page points at.
    expect(scopes).toContain(`aria-labelledby="${DIRECTORY_TITLE_ID}"`);
    expect(skills).toContain('aria-labelledby="skills-title"');
    expect(agents).toContain('aria-label="Agents"');
    // No surface names a second list region: the scopes table's scroll container is the only
    // other one, and it is named for the table, not for the list.
    expect(
      scopes.match(/<section[^>]*aria-labelledby="directory-table-title"/gu) ?? [],
    ).toHaveLength(1);
    expect(skills.match(/role="region"/gu) ?? []).toHaveLength(1);
    expect(agents.match(/<section\b/gu) ?? []).toHaveLength(1);
  });
});

describe("account menu", () => {
  it("names the dark-mode control after its state", () => {
    renderUserMenu();
    const off = menuItems().find((item) => item.label.startsWith("Dark mode"));
    expect(off?.label).toBe("Dark mode, off");

    mocks.mode.current = "dark";
    renderUserMenu();
    const on = menuItems().find((item) => item.label.startsWith("Dark mode"));
    expect(on?.label).toBe("Dark mode, on");

    on?.onClick?.();
    expect(mocks.toggleMode).toHaveBeenCalledOnce();
  });

  it("links your scopes to the scope directory", () => {
    renderUserMenu();
    const item = menuItems().find((entry) => entry.label === "Your scopes");
    expect(item).toBeDefined();
    item?.onClick?.();
    expect(mocks.push).toHaveBeenCalledWith("/scopes");
  });

  it("shows the agents and apps links only when a resource publishes them", () => {
    const plain = renderUserMenu();
    expect(plain).not.toContain('href="/agents"');
    expect(plain).not.toContain('href="/apps"');

    const offered = renderUserMenu({ showAgents: true, showApps: true });
    expect(offered).toContain('href="/agents"');
    expect(offered).toContain('href="/apps"');
  });
});
