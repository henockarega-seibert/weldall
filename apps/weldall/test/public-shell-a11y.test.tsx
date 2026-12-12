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

import { PublicPage } from "../src/app/_components/public-page";

const viewer = "sam@example.com";

/** The opening tag that carries `needle`, so a class or attribute can be read off that element. */
function openTag(html: string, needle: string) {
  const at = html.indexOf(needle);
  expect(at, `no element carries ${needle}`).toBeGreaterThan(-1);
  return html.slice(html.lastIndexOf("<", at), html.indexOf(">", at) + 1);
}

/** The shell as a signed-in reader or administrator sees it, with the 404's session-free mode. */
async function renderShell({
  admin = false,
  email = viewer,
}: { admin?: boolean; email?: string } = {}) {
  mocks.getSession.mockResolvedValue({ user: { email } });
  mocks.isAdminEmail.mockResolvedValue(admin);
  mocks.canViewStatistics.mockResolvedValue(admin);
  const shell = await PublicPage({ children: <p>page body</p>, requiresSession: false });
  return renderToStaticMarkup(shell);
}

beforeEach(() => {
  mocks.getSession.mockReset();
  mocks.isAdminEmail.mockReset();
  mocks.canViewStatistics.mockReset();
});

describe("public nav at phone width", () => {
  it("hides the desktop links with display:none instead of leaving them on screen unnamed", async () => {
    const html = await renderShell();

    // max-md:hidden is Tailwind's `@media (width < 48rem) { display: none }`, so the 390px
    // capture falls inside it. sr-only and friends would keep the links focusable off screen.
    const browseNav = openTag(html, 'aria-label="Browse"');
    expect(browseNav.startsWith("<nav")).toBe(true);
    expect(browseNav).toContain("max-md:hidden");
    expect(browseNav).not.toMatch(/sr-only|invisible|opacity-0|clip/);

    const connectors = openTag(html, 'class="directory-nav max-md:hidden"');
    expect(connectors.startsWith("<div")).toBe(true);
    expect(html.slice(html.indexOf(connectors))).toContain('href="/connectors"');
  });

  it("collapses to the one labelled menu button the admin shell uses", async () => {
    const html = await renderShell();

    // "Open navigation" is MobileNavToggle's label, so both shells name the control the same.
    const trigger = openTag(html, 'aria-label="Open navigation"');
    expect(trigger.startsWith("<button")).toBe(true);
    expect(trigger).toContain('aria-expanded="false"');
    expect(trigger).toContain('aria-haspopup="dialog"');

    // The trigger sits in the wrapper that disappears from the md breakpoint up, so it is the
    // phone-only control and not a second way into the nav on a desktop.
    const wrapper = /<div class="md:hidden">([\s\S]*?)<\/div>/u.exec(html)?.[1] ?? "";
    expect(wrapper).toContain('aria-label="Open navigation"');
  });

  it("keeps every destination reachable in the drawer behind that button", async () => {
    const html = await renderShell({ admin: true });

    const drawer = openTag(html, 'aria-label="Navigation"');
    expect(drawer.startsWith("<dialog")).toBe(true);
    expect(drawer).not.toMatch(/\sopen[\s>=]/u);

    const body = html.slice(html.indexOf(drawer));
    for (const href of [
      "/skills",
      "/agents",
      "/apps",
      "/resources",
      "/scopes",
      "/statistics",
      "/admin",
      "/connectors",
    ]) {
      expect(body, `the drawer drops ${href}`).toContain(`href="${href}"`);
    }
  });
});

describe("main content landmark", () => {
  it("carries the skip link's target on the one main element", async () => {
    const html = await renderShell();

    const skip = openTag(html, 'href="#main-content"');
    expect(skip.startsWith("<a")).toBe(true);
    expect(html.indexOf('href="#main-content"')).toBeLessThan(html.indexOf("<main"));

    const mains = html.match(/<main\b[^>]*>/gu) ?? [];
    expect(mains).toHaveLength(1);
    expect(mains[0]).toContain('id="main-content"');
    // A skip link that moves focus nowhere is the failure; the id alone is not the target.
    expect(mains[0]).toContain('tabindex="-1"');
    expect(html.match(/id="main-content"/gu) ?? []).toHaveLength(1);
  });
});
