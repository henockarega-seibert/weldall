import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  isAdminEmail: vi.fn(),
  canViewStatistics: vi.fn(),
  requireAdminUser: vi.fn(),
  redirect: vi.fn(),
  adminAssignments: vi.fn(),
  verifiedUsers: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  usePathname: () => "/statistics",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: "light", toggleMode: vi.fn() }),
}));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
  queueOperationSuccess: vi.fn(),
}));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/admin/service", () => ({
  ADMIN_SCOPE_KEY: "weldall:administer",
  isAdminEmail: mocks.isAdminEmail,
  requireAdminUser: mocks.requireAdminUser,
  countVerifiedAdminEmails: (assigned: string[], verified: string[]) => {
    const verifiedEmails = new Set(verified.map((email) => email.toLowerCase()));
    return new Set(
      assigned.map((email) => email.toLowerCase()).filter((email) => verifiedEmails.has(email)),
    ).size;
  },
}));
vi.mock("@/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("@/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("@/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("@/server/statistics/access", () => ({ canViewStatistics: mocks.canViewStatistics }));
vi.mock("@/server/statistics/service", () => ({ getUsageStatistics: async () => null }));
vi.mock("@weldall/db", () => ({
  STATISTICS_SCOPE_KEY: "weldall:statistics",
  db: {
    emailScopeAssignment: { findMany: mocks.adminAssignments },
    user: { findMany: mocks.verifiedUsers },
  },
}));
// The directory chrome and the dashboard have their own tests; here each shell only has to say
// which one wrapped the page.
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children?: ReactNode }) => (
    <header data-public-shell="">{children}</header>
  ),
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
vi.mock("../src/app/_components/statistics-dashboard", () => ({
  StatisticsDashboard: () => <p>statistics dashboard</p>,
}));

import StatisticsPage from "../src/app/statistics/page";

const ADMIN_EMAIL = "alice@example.com";
const VIEWER_EMAIL = "user@example.com";

async function render(): Promise<string> {
  return renderToStaticMarkup(await StatisticsPage({ searchParams: Promise.resolve({}) }));
}

/** Where a phrase sits in the page, so "inside the shell" is measured and not assumed. */
function indexOf(html: string, phrase: string): number {
  const index = html.indexOf(phrase);
  expect(index).toBeGreaterThanOrEqual(0);
  return index;
}

beforeEach(() => {
  mocks.redirect.mockReset();
  mocks.getSession.mockReset().mockResolvedValue({ user: { id: "user-1", email: ADMIN_EMAIL } });
  mocks.isAdminEmail.mockReset().mockResolvedValue(true);
  mocks.canViewStatistics.mockReset().mockResolvedValue(false);
  // Holding weldall:administer: the refusal offers the grant instead of a request to send.
  mocks.requireAdminUser.mockReset().mockResolvedValue({ id: "user-1", email: ADMIN_EMAIL });
  mocks.adminAssignments.mockReset().mockResolvedValue([{ normalizedEmail: ADMIN_EMAIL }]);
  mocks.verifiedUsers.mockReset().mockResolvedValue([{ email: ADMIN_EMAIL }]);
});

describe("S46: statistics renders inside the admin shell", () => {
  it("keeps the admin navigation around the dashboard", async () => {
    mocks.canViewStatistics.mockResolvedValue(true);

    const html = await render();

    expect(mocks.redirect).not.toHaveBeenCalled();
    // The shell the administrator arrived from, with the entry they clicked still in it.
    const nav = indexOf(html, 'href="/statistics"');
    expect(nav).toBeLessThan(indexOf(html, 'role="main"'));
    expect(html).toContain('href="/admin/audit"');
    // The page itself sits in the shell's main region.
    expect(indexOf(html, "statistics dashboard")).toBeGreaterThan(indexOf(html, 'role="main"'));
    expect(html).not.toContain("data-public-shell");
  });

  it("keeps the shell around the gate a refused administrator reads", async () => {
    const html = await render();

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(indexOf(html, 'href="/statistics"')).toBeLessThan(indexOf(html, 'role="main"'));
    // The gate is inside the shell's main region, not on the public page.
    expect(indexOf(html, "Statistics access required")).toBeGreaterThan(
      indexOf(html, 'role="main"'),
    );
    expect(html).toContain("You hold weldall:administer, so you can grant it yourself.");
    expect(html).toContain('href="/admin/assignments/new?scope=weldall:statistics"');
    expect(html).not.toContain("data-public-shell");
  });

  it("keeps the directory shell for a reader without administration", async () => {
    mocks.getSession.mockResolvedValue({ user: { id: "user-2", email: VIEWER_EMAIL } });
    mocks.isAdminEmail.mockResolvedValue(false);
    mocks.requireAdminUser.mockRejectedValue(new Error("FORBIDDEN"));

    const html = await render();

    expect(html).toContain("data-public-shell");
    expect(html).toContain(`Signed in as ${VIEWER_EMAIL}`);
    // The admin nav would be a wall of refusals for this reader, so it is not the shell here.
    expect(html).not.toContain('href="/admin/audit"');
  });
});
