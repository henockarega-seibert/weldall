import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn(),
  isAdminEmail: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/admin/service", () => ({ isAdminEmail: mocks.isAdminEmail }));

// The real PublicPage resolves its own session, so the test renders the shell it wraps the page in.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => (
    <div className="public-page">
      <header className="directory-header" />
      <main className="public-page-main">{children}</main>
    </div>
  ),
}));

import ConnectorsPage, { ConnectorsNotice, metadata } from "../src/app/connectors/page";

const viewer = "sam@example.com";
const administrator = "admin@example.com";

async function render() {
  return renderToStaticMarkup(await ConnectorsPage());
}

beforeEach(() => {
  mocks.getSession.mockReset().mockResolvedValue({ user: { email: viewer } });
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.isAdminEmail.mockReset().mockResolvedValue(false);
});

describe("/connectors explanation page", () => {
  it("renders inside the directory shell", async () => {
    const html = await render();
    const main = html.indexOf('class="public-page-main"');

    expect(html).toContain('class="public-page"');
    expect(html).toContain('class="directory-header"');
    expect(main).toBeGreaterThan(-1);
    expect(html.indexOf("Connectors")).toBeGreaterThan(main);
  });

  it("says connectors are managed by an administrator", async () => {
    const html = await render();

    expect(html).toContain("An administrator adds each connector");
    expect(html).toContain("You cannot add one yourself");
  });

  it("sets the tab title", () => {
    expect(metadata.title).toBe("Connectors");
  });

  it("links an administrator to the administration page", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);
    const html = await render();

    expect(mocks.isAdminEmail).toHaveBeenCalledWith(viewer);
    expect(html).toContain('href="/admin/connectors"');
  });

  it("hides the administration link from everyone else", async () => {
    const html = await render();

    expect(mocks.isAdminEmail).toHaveBeenCalledWith(viewer);
    expect(html).not.toContain("/admin/connectors");
    expect(html).toContain("Ask an administrator");
  });

  it("reads the session server-side and names no administrator", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);
    const html = await render();

    expect(mocks.getSession).toHaveBeenCalledOnce();
    expect(html).not.toContain(administrator);
    expect(html).not.toContain(viewer);
  });

  it("redirects a signed-out visitor to the login page", async () => {
    mocks.getSession.mockResolvedValue(null);

    await expect(ConnectorsPage()).rejects.toThrow("redirect");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
    expect(mocks.isAdminEmail).not.toHaveBeenCalled();
  });

  it("takes no page props, so no query parameter or route segment reaches the copy", () => {
    expect(ConnectorsPage).toHaveLength(0);
    expect(ConnectorsNotice).toHaveLength(1);
  });

  it("leaves the /connectors/[key] proxy route alone", () => {
    const route = new URL("../src/app/connectors/[key]/route.ts", import.meta.url);

    expect(readFileSync(route, "utf8")).toContain("handle as GET");
    expect(existsSync(new URL("../src/app/connectors/[key]/page.tsx", import.meta.url))).toBe(
      false,
    );
  });
});
