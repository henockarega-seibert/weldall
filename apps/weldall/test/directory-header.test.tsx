import { renderToStaticMarkup } from "react-dom/server";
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
  DirectoryHeader,
  MAIN_CONTENT_ID,
  prepareMainContent,
} from "../src/app/_components/directory-header";
import { DirectoryUserMenu } from "../src/app/_components/directory-user-menu";

type MenuItem = { label: string; onClick?: () => void; isDisabled?: boolean };
type MenuOption = MenuItem | { type: "section"; title?: string; items: MenuItem[] };

const logoUrls = { light: "", dark: "" };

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
