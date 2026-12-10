import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn(),
  installationCompleted: vi.fn(),
  publicLoginProviders: vi.fn(),
  requireAdminUser: vi.fn(),
  adminAssignments: vi.fn(),
  verifiedUsers: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/auth/login-service", () => ({
  installationCompleted: mocks.installationCompleted,
  publicLoginProviders: mocks.publicLoginProviders,
  firstProviderId: () => "00000000-0000-4000-8000-000000000001",
  callbackUrl: (id: string) => `https://weldall.example.com/api/auth/callback/${id}`,
}));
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
  // The fresh-install copy only asks whether an administrator exists; one does here.
  countVerifiedAdminEmails: () => 1,
}));
// The shells resolve a session and a header of their own; these assertions are about the bodies.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: ReactNode }) => <main>{children}</main>,
}));
vi.mock("../src/app/_components/admin-frame", () => ({
  AdminFrame: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  AdminPageChrome: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock("../src/app/_components/appearance-sequence", () => ({
  AppearanceSequence: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock("../src/app/login/login-options", () => ({ LoginOptions: () => <span /> }));

import AdminLayout from "../src/app/admin/layout";
import AccessDeniedPage from "../src/app/access-denied/page";
import Login from "../src/app/login/page";
import Setup from "../src/app/setup/page";

const viewer = "sam@example.com";

const signedIn = () =>
  mocks.getSession.mockResolvedValue({ user: { id: "user-sam", email: viewer } });

const renderLogin = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(await Login({ searchParams: Promise.resolve(query) }));

beforeEach(() => {
  mocks.getSession.mockReset().mockResolvedValue(null);
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.installationCompleted.mockReset().mockResolvedValue(true);
  mocks.publicLoginProviders.mockReset().mockResolvedValue([]);
  mocks.requireAdminUser.mockReset().mockRejectedValue(new Error("FORBIDDEN"));
  mocks.adminAssignments.mockReset().mockResolvedValue([]);
  mocks.verifiedUsers.mockReset().mockResolvedValue([]);
  // The installer form renders only once the deployment carries its setup secrets.
  vi.stubEnv("WELDALL_SETUP_TOKEN", "t".repeat(43));
  vi.stubEnv("WELDALL_CREDENTIAL_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
});

afterEach(() => vi.unstubAllEnvs());

describe("a finished installation has no setup page", () => {
  it("sends /setup to the administration overview instead of the login page", async () => {
    await expect(Setup({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect");

    expect(mocks.redirect).toHaveBeenCalledWith("/admin");
    expect(mocks.redirect).not.toHaveBeenCalledWith("/login");
  });

  it("leaves the installer open while installation is incomplete", async () => {
    mocks.installationCompleted.mockResolvedValue(false);

    const html = renderToStaticMarkup(await Setup({ searchParams: Promise.resolve({}) }));

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(html).toContain("<form");
  });

  it("redirects to a route that still refuses a signed-out and a non-admin session", async () => {
    // The overview admits nobody by itself, so the gate it lands behind is asked here.
    await expect(AdminLayout({ children: <p>overview</p> })).rejects.toThrow("redirect");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
    expect(mocks.requireAdminUser).not.toHaveBeenCalled();

    mocks.redirect.mockClear();
    mocks.getSession.mockResolvedValue({ user: { id: "user-sam" } });
    await expect(AdminLayout({ children: <p>overview</p> })).rejects.toThrow("redirect");
    expect(mocks.requireAdminUser).toHaveBeenCalledWith("user-sam");
    expect(mocks.redirect).toHaveBeenCalledWith("/access-denied");

    mocks.redirect.mockClear();
    mocks.requireAdminUser.mockResolvedValue({ id: "user-sam", email: viewer });
    const html = renderToStaticMarkup(await AdminLayout({ children: <p>overview</p> }));

    expect(html).toContain("overview");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe("the first-run addresses name the account", () => {
  it("names the signed-in account on /login", async () => {
    signedIn();

    expect(await renderLogin()).toContain(`Signed in as ${viewer}`);
  });

  it("names the account an authorize request is about to grant to", async () => {
    signedIn();

    const html = await renderLogin({ client: "cli", scope: "openid" });

    expect(html).toContain(`Signed in as ${viewer}`);
    expect(html).toContain('href="/skills"');
  });

  it("claims no account on /login without a session", async () => {
    expect(await renderLogin()).not.toContain("Signed in as");
  });

  it("names the denied account on /access-denied, once", async () => {
    signedIn();

    const html = renderToStaticMarkup(await AccessDeniedPage());

    expect(html).toContain("Administrator access required");
    expect(html).toContain(`Signed in as ${viewer}`);
    expect(html.split(`Signed in as ${viewer}`).length - 1).toBe(1);
  });
});
