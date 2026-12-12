import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  canViewStatistics: vi.fn(),
  getSession: vi.fn(),
  isAdminEmail: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  usePathname: () => "/skills",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/admin/service", () => ({ isAdminEmail: mocks.isAdminEmail }));
vi.mock("@/server/statistics/access", () => ({ canViewStatistics: mocks.canViewStatistics }));
vi.mock("@/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("@/server/agents/service", () => ({ agentsOffered: async () => true }));
vi.mock("@/server/apps/service", () => ({ appsOffered: async () => true }));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: "light", toggleMode: vi.fn() }),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
  queueOperationSuccess: vi.fn(),
}));

import { AdminFrame, focusSkipTarget } from "../src/app/_components/admin-frame";
import {
  DirectoryHeader,
  MAIN_CONTENT_ID,
  mainContentProps,
  prepareMainContent,
} from "../src/app/_components/directory-header";
import { PublicPage } from "../src/app/_components/public-page";

const logoUrls = { light: "", dark: "" };

/** The opening tag that carries `needle`, so an attribute can be read off that element. */
function openTag(html: string, needle: string) {
  const at = html.indexOf(needle);
  expect(at, `no element carries ${needle}`).toBeGreaterThan(-1);
  return html.slice(html.lastIndexOf("<", at), html.indexOf(">", at) + 1);
}

/** The shell as a visitor without a session sees it: the header, the link and the page's main. */
async function renderPublicPage() {
  mocks.getSession.mockResolvedValue(null);
  const shell = await PublicPage({ children: <p>page body</p>, requiresSession: false });
  return renderToStaticMarkup(shell);
}

const renderAdminFrame = () =>
  renderToStaticMarkup(
    <AdminFrame>
      <p>page body</p>
    </AdminFrame>,
  );

beforeEach(() => {
  mocks.getSession.mockReset();
  mocks.isAdminEmail.mockReset();
  mocks.canViewStatistics.mockReset();
});

describe("public page shell", () => {
  it("serves the skip link and the landmark it names in one markup", async () => {
    const html = await renderPublicPage();

    const skip = openTag(html, `href="#${MAIN_CONTENT_ID}"`);
    expect(skip.startsWith("<a")).toBe(true);
    expect(html.indexOf(skip)).toBeLessThan(html.indexOf("<main"));

    const mains = html.match(/<main\b[^>]*>/gu) ?? [];
    expect(mains).toHaveLength(1);
    expect(mains[0]).toContain(`id="${mainContentProps.id}"`);
    expect(mains[0]).toContain(`tabindex="${mainContentProps.tabIndex}"`);
  });
});

describe("directory header shell", () => {
  it("serves the link before the page's main, with the drawer in between", () => {
    const html = renderToStaticMarkup(
      <div className="skill-directory-page">
        <DirectoryHeader logoUrls={logoUrls}>
          <span>menu</span>
        </DirectoryHeader>
        <main className="skill-directory-main">
          <p>page body</p>
        </main>
      </div>,
    );

    const skip = openTag(html, `href="#${MAIN_CONTENT_ID}"`);
    expect(skip.startsWith("<a")).toBe(true);
    expect(html.indexOf(skip)).toBeLessThan(html.indexOf("<main"));

    // The drawer's dialog renders between the header and the main, which is why the target is
    // resolved by walking siblings rather than by reading the header's next one.
    const header = html.indexOf("<header");
    const drawer = html.indexOf("<dialog");
    expect(drawer).toBeGreaterThan(header);
    expect(drawer).toBeLessThan(html.indexOf("<main"));
  });

  it("gives that main the id and the focus stop once the drawer sits before it", () => {
    // The real document order on every page that renders the header directly.
    const nodes = ["a", "header", "dialog", "main"].map((tagName) => ({
      tagName: tagName.toUpperCase(),
      id: "",
      tabIndex: 0,
      nextElementSibling: null as unknown,
    }));
    nodes.forEach((node, index) => {
      node.nextElementSibling = nodes[index + 1] ?? null;
    });

    prepareMainContent(nodes[1] as unknown as Element);

    expect(nodes[3]).toMatchObject({ id: MAIN_CONTENT_ID, tabIndex: -1 });
    // The drawer is not the target and keeps its own attributes.
    expect(nodes[2]).toMatchObject({ id: "", tabIndex: 0 });
  });

  it("leaves a page whose shell renders no main alone", () => {
    const dialog = { tagName: "DIALOG", id: "", tabIndex: 0, nextElementSibling: null };

    prepareMainContent({ nextElementSibling: dialog } as unknown as Element);
    prepareMainContent(null);

    expect(dialog).toMatchObject({ id: "", tabIndex: 0 });
  });
});

describe("admin shell", () => {
  it("serves the link and the landmark the library renders", () => {
    const html = renderAdminFrame();

    const skip = openTag(html, 'href="#astryx-app-shell-main"');
    expect(skip.startsWith("<a")).toBe(true);
    expect(html.indexOf(skip)).toBeLessThan(html.indexOf('id="astryx-app-shell-main"'));

    const landmarks = html.match(/<[a-z]+[^>]*id="astryx-app-shell-main"[^>]*>/gu) ?? [];
    expect(landmarks).toHaveLength(1);
    expect(landmarks[0]).toContain('role="main"');
  });

  it("makes that landmark a focus stop", () => {
    const main = { tabIndex: 0 };
    focusSkipTarget({
      querySelector: (selector: string) => {
        expect(selector).toBe("#astryx-app-shell-main");
        return main;
      },
    } as unknown as ParentNode);
    expect(main.tabIndex).toBe(-1);
  });
});
