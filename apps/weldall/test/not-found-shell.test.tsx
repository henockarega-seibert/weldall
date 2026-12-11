import { renderToReadableStream } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn(),
  isAdminEmail: vi.fn(),
  canViewStatistics: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  usePathname: () => "/this-route-does-not-exist",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/admin/service", () => ({ isAdminEmail: mocks.isAdminEmail }));
vi.mock("@/server/statistics/access", () => ({ canViewStatistics: mocks.canViewStatistics }));
vi.mock("@/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("@/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("@/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("@astryxdesign/core/Avatar", () => ({ Avatar: () => null }));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));

import NotFound, { metadata } from "../src/app/not-found";
import { Providers } from "../src/app/providers";

const viewer = "sam@example.com";

// The 404 is an async server component, so it renders through the streaming
// renderer: the static one rejects a suspended tree.
async function render() {
  const stream = await renderToReadableStream(<NotFound />);
  await stream.allReady;
  return new Response(stream).text();
}

async function renderInApp(node: ReactNode) {
  const stream = await renderToReadableStream(<Providers initialMode="light">{node}</Providers>);
  await stream.allReady;
  return new Response(stream).text();
}

beforeEach(() => {
  mocks.getSession.mockReset().mockResolvedValue({ user: { email: viewer } });
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.isAdminEmail.mockReset().mockResolvedValue(false);
  mocks.canViewStatistics.mockReset().mockResolvedValue(false);
});

describe("404 page", () => {
  it("renders inside the public shell, not a bare login panel", async () => {
    const html = await render();
    const main = html.indexOf('class="public-page-main"');

    expect(html).toContain('class="public-page"');
    expect(html).toContain('class="directory-header"');
    expect(main).toBeGreaterThan(-1);
    expect(html.indexOf("Page not found")).toBeGreaterThan(main);
    expect(html).not.toContain("login-shell");
  });

  it("keeps the search trigger, the browse nav and the account menu in the shell", async () => {
    const html = await render();

    expect(html).toContain('aria-label="Search skills, resources, scopes"');
    expect(html).toContain('aria-label="Browse"');
    expect(html).toContain('href="/skills"');
    expect(html).toContain('aria-label="Account: sam@example.com"');
    expect(html).toContain("Skip to content");
  });

  it("offers a way back to the directories", async () => {
    const html = await render();

    expect(html).toContain("Back to skills");
    expect(html).toContain('href="/skills"');
  });

  it("answers a signed-out visitor with the 404 instead of a login redirect", async () => {
    mocks.getSession.mockResolvedValue(null);
    const html = await render();

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(html).toContain('class="public-page"');
    expect(html).toContain("Page not found");
    expect(html).toContain('href="/login"');
    expect(mocks.isAdminEmail).not.toHaveBeenCalled();
  });

  it("reads the session once for the shell", async () => {
    await render();

    expect(mocks.getSession).toHaveBeenCalledOnce();
    expect(mocks.isAdminEmail).toHaveBeenCalledWith(viewer);
  });

  // The app-wide viewport is covered by the "app shell" tests below; this one
  // keeps the 404's own tree free of it.
  it("adds no empty named region of its own", async () => {
    const html = await render();

    expect(html).not.toContain('aria-label="Notifications"');
    expect(html).not.toContain('role="region"');
  });

  it("sets the tab title", () => {
    expect(metadata.title).toBe("Page not found");
  });
});

describe("app shell", () => {
  it("mounts no empty named Notifications region", async () => {
    const html = await renderInApp(<p>page</p>);

    expect(html).not.toContain('aria-label="Notifications"');
    expect(html).not.toContain('role="region"');
  });

  it("renders the 404 inside that shell, still without the region", async () => {
    const html = await renderInApp(<NotFound />);
    const main = html.indexOf('class="public-page-main"');

    expect(html).toContain('class="directory-header"');
    expect(main).toBeGreaterThan(-1);
    expect(html.indexOf("Page not found")).toBeGreaterThan(main);
    expect(html).toContain('href="/skills"');
    expect(html).not.toContain('aria-label="Notifications"');
    expect(html).not.toContain('role="region"');
  });
});
