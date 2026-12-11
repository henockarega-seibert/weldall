import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** `notFound()` throws in the router; the sentinel stands in for that throw here. */
const NOT_FOUND = new Error("notFound");

const mocks = vi.hoisted(() => ({
  pathname: { current: "/admin" },
  notFound: vi.fn(),
  redirect: vi.fn(),
  getSession: vi.fn(),
  isAdminEmail: vi.fn(),
  canViewStatistics: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: mocks.redirect,
  usePathname: () => mocks.pathname.current,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: "light", toggleMode: vi.fn() }),
}));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
  queueOperationSuccess: vi.fn(),
}));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/admin/service", () => ({ isAdminEmail: mocks.isAdminEmail }));
vi.mock("@/server/statistics/access", () => ({ canViewStatistics: mocks.canViewStatistics }));
vi.mock("@/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("@/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("@/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("@astryxdesign/core/Avatar", () => ({ Avatar: () => null }));

import AdminCatchAllPage from "../src/app/admin/[...rest]/page";
import AdminNotFound from "../src/app/admin/not-found";
import PublicNotFound from "../src/app/not-found";
import { AdminFrame } from "../src/app/_components/admin-frame";
import { AdminPageChrome } from "../src/app/_components/herocrumbs";

/** The admin layout's own tree: sidebar, herocrumb heading, then the boundary. */
function renderAdminRoute(pathname: string) {
  mocks.pathname.current = pathname;
  return renderToStaticMarkup(
    <AdminFrame>
      <AdminPageChrome>
        <AdminNotFound />
      </AdminPageChrome>
    </AdminFrame>,
  );
}

/** The root 404 is an async server component, so it renders through the streaming renderer. */
async function renderPublicNotFound(pathname: string) {
  mocks.pathname.current = pathname;
  const stream = await renderToReadableStream(<PublicNotFound />);
  await stream.allReady;
  return new Response(stream).text();
}

function countH1(html: string): number {
  return html.match(/<h1[\s>]/gu)?.length ?? 0;
}

beforeEach(() => {
  mocks.pathname.current = "/admin";
  mocks.notFound.mockReset().mockImplementation(() => {
    throw NOT_FOUND;
  });
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.getSession.mockReset().mockResolvedValue({ user: { email: "admin@example.com" } });
  mocks.isAdminEmail.mockReset().mockResolvedValue(true);
  mocks.canViewStatistics.mockReset().mockResolvedValue(false);
});

describe("admin catch-all", () => {
  it("sends an unmatched admin address to the boundary instead of rendering a page", () => {
    expect(() => AdminCatchAllPage()).toThrow(NOT_FOUND);
    expect(mocks.notFound).toHaveBeenCalledOnce();
  });

  it("answers an unmatched admin path inside the admin shell", () => {
    const html = renderAdminRoute("/admin/this-page-does-not-exist");

    // The admin chrome: the sidebar landmark and its links, never the public header's browse nav.
    expect(html).toContain('aria-label="Side navigation"');
    expect(html).toContain('href="/admin/users"');
    expect(html).not.toContain('aria-label="Browse"');
    expect(html).not.toContain('href="/skills"');
  });

  it("renders the one admin 404 template with one heading and the failing address", () => {
    const html = renderAdminRoute("/admin/this-page-does-not-exist");

    expect(countH1(html)).toBe(1);
    expect(html.split("Page not found").length - 1).toBe(1);
    expect(html).toContain("<code>/admin/this-page-does-not-exist</code>");
    expect(html).toContain("Back to overview");
    expect(html).not.toContain("Back to skills");
  });
});

describe("public paths", () => {
  it("keep the public 404 outside the admin shell", async () => {
    const html = await renderPublicNotFound("/this-page-does-not-exist");

    expect(html).toContain('aria-label="Browse"');
    expect(html).not.toContain('aria-label="Side navigation"');
    expect(html).toContain("Back to skills");
    expect(html).not.toContain("Back to overview");
  });
});
