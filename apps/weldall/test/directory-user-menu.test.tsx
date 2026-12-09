import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  pathname: { current: "/skills" },
  mode: { current: "light" as "light" | "dark" },
  toggleMode: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname.current,
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: mocks.mode.current, toggleMode: mocks.toggleMode }),
}));
vi.mock("@astryxdesign/core/Avatar", () => ({ Avatar: () => null }));
vi.mock("@astryxdesign/core/DropdownMenu", () => ({ DropdownMenu: () => null }));
vi.mock("../src/app/_components/directory-primitive-search", () => ({
  DirectoryPrimitiveSearch: () => null,
}));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));

import { DirectoryUserMenu } from "../src/app/_components/directory-user-menu";

const renderMenu = (
  options: {
    isAdmin?: boolean;
    canViewStatistics?: boolean;
    showAgents?: boolean;
    showApps?: boolean;
  } = {},
) =>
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

describe("directory user menu", () => {
  it("links Administration to the admin overview", () => {
    const html = renderMenu({ isAdmin: true });
    expect(html).toContain('href="/admin"');
    expect(html).not.toContain('href="/admin/resources"');
  });

  it("hides Administration from non-admins", () => {
    expect(renderMenu()).not.toContain('href="/admin"');
  });

  it("keeps the agents and apps links behind their capability flags", () => {
    const plain = renderMenu({ isAdmin: true });
    expect(plain).not.toContain('href="/agents"');
    expect(plain).not.toContain('href="/apps"');

    const offered = renderMenu({ isAdmin: true, showAgents: true, showApps: true });
    expect(offered).toContain('href="/agents"');
    expect(offered).toContain('href="/apps"');
  });

  it("keeps the remaining links on their existing targets", () => {
    const html = renderMenu({ isAdmin: true, canViewStatistics: true });
    for (const href of ["/skills", "/resources", "/scopes", "/statistics"]) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(renderMenu()).not.toContain('href="/statistics"');
  });
});
