import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pathname: { current: "/admin" },
  redirect: vi.fn(),
  getSession: vi.fn(),
  requireAdminUser: vi.fn(),
  adminAssignments: vi.fn(),
  verifiedUsers: vi.fn(),
}));

vi.mock("next/navigation", () => ({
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
vi.mock("@weldall/db", () => ({
  STATISTICS_SCOPE_KEY: "weldall:statistics",
  db: {
    emailScopeAssignment: { findMany: mocks.adminAssignments },
    user: { findMany: mocks.verifiedUsers },
  },
}));
vi.mock("@/server/admin/service", () => ({
  ADMIN_SCOPE_KEY: "weldall:administer",
  requireAdminUser: mocks.requireAdminUser,
  // The real helper lowercases both sides; only the fresh-install copy depends on the count.
  countVerifiedAdminEmails: (assigned: string[], verified: string[]) => {
    const verifiedEmails = new Set(verified.map((address) => address.trim().toLowerCase()));
    return new Set(
      assigned
        .map((address) => address.trim().toLowerCase())
        .filter((address) => verifiedEmails.has(address)),
    ).size;
  },
}));
// The real PublicPage is an async server component that resolves the session, so the test renders
// the shell it wraps the denial in instead.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => (
    <main className="public-page-main">{children}</main>
  ),
}));

import AdminNotFound from "../src/app/admin/not-found";
import AccessDeniedPage from "../src/app/access-denied/page";
import { AdminFrame } from "../src/app/_components/admin-frame";
import { AdminPageChrome } from "../src/app/_components/herocrumbs";

const administrator = "admin@example.com";
const administratorId = "user-admin";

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

function countH1(html: string): number {
  return html.match(/<h1[\s>]/gu)?.length ?? 0;
}

function adminSignedIn() {
  mocks.getSession.mockResolvedValue({ user: { id: administratorId, email: administrator } });
  mocks.requireAdminUser.mockResolvedValue({ id: administratorId, email: administrator });
}

beforeEach(() => {
  mocks.pathname.current = "/admin";
  mocks.getSession.mockReset().mockResolvedValue(null);
  mocks.requireAdminUser.mockReset().mockRejectedValue(new Error("FORBIDDEN"));
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.adminAssignments.mockReset().mockResolvedValue([]);
  mocks.verifiedUsers.mockReset().mockResolvedValue([]);
});

describe("one admin 404", () => {
  const routes = ["/admin/this-page-does-not-exist", "/admin/machines/does-not-exist"];

  it.each(routes)("keeps %s inside the admin shell with one h1", (pathname) => {
    const html = renderAdminRoute(pathname);

    expect(countH1(html)).toBe(1);
    // The admin chrome: the sidebar landmark and its collection links, not the public header.
    expect(html).toContain('aria-label="Side navigation"');
    expect(html).toContain('href="/admin/users"');
    expect(html).toContain('href="/admin/audit"');
    expect(html).not.toContain('aria-label="Browse"');
  });

  it.each(routes)("names the failing address on %s", (pathname) => {
    const html = renderAdminRoute(pathname);

    expect(html).toMatch(new RegExp(`<code[^>]*>${pathname}</code>`, "u"));
    expect(html).toContain("Back to overview");
    expect(html).toContain('href="/admin"');
    expect(html).not.toContain("Back to skills");
    expect(html).not.toContain("The skill, agent or app you followed");
  });

  it("offers the collection the address belongs to", () => {
    const html = renderAdminRoute("/admin/machines/does-not-exist");

    expect(html).toContain("Back to Machine clients");
    expect(html).toContain('href="/admin/machines"');
    expect(html.split("Back to ").length - 1).toBe(2);
  });

  it("offers only the overview for an address in no collection", () => {
    const html = renderAdminRoute("/admin/this-page-does-not-exist");

    expect(html).toContain("Page not found");
    expect(html.split("Back to ").length - 1).toBe(1);
    // A near miss of a collection name must not link back to itself.
    const nearMiss = renderAdminRoute("/admin/machinesx/does-not-exist");
    expect(nearMiss).not.toContain("Back to Machine clients");
    expect(nearMiss.split("Back to ").length - 1).toBe(1);
  });
});

describe("access-denied preview", () => {
  it("renders the denial for an administrator with a preview note instead of redirecting", async () => {
    adminSignedIn();

    const html = renderToStaticMarkup(await AccessDeniedPage());

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(html).toContain("Administrator access required");
    expect(html).toContain(`Signed in as ${administrator}`);
    expect(html).toContain("so this is the page a person without weldall:administer sees");
    expect(countH1(html)).toBe(1);
  });

  it("shows the request text the refused person sends", async () => {
    adminSignedIn();

    const html = renderToStaticMarkup(await AccessDeniedPage());

    expect(html).toContain(
      "Please grant the weldall:administer scope to the person who sends this request so I can open /admin.",
    );
    expect(html).toContain("Send this to a Weldall administrator.");
    expect(html).toContain("Copy request");
    expect(html).not.toContain("no administrator yet");
  });

  it("still renders the denial for a refused session, with no preview note", async () => {
    mocks.getSession.mockResolvedValue({ user: { id: "user-sam", email: "sam@example.com" } });
    mocks.adminAssignments.mockResolvedValue([{ normalizedEmail: administrator }]);
    mocks.verifiedUsers.mockResolvedValue([{ email: administrator }]);

    const html = renderToStaticMarkup(await AccessDeniedPage());

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(html).toContain(
      "An administrator must grant it before you can open the administration area.",
    );
    expect(html).not.toContain("so this is the page a person without");
  });

  it("sends a signed-out visitor to the login page", async () => {
    await expect(AccessDeniedPage()).rejects.toThrow("redirect");

    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });
});
