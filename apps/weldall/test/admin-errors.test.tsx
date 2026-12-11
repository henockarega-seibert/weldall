import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  class AdminDomainError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message);
      this.name = "AdminDomainError";
    }
  }
  return {
    AdminDomainError,
    pathname: { current: "/admin" },
    titles: [] as string[],
    redirect: vi.fn(),
    getSession: vi.fn(),
    requireAdminUser: vi.fn(),
    isAdminEmail: vi.fn(),
    listUsers: vi.fn(),
    listResources: vi.fn(),
    listMachineClients: vi.fn(),
    listConnections: vi.fn(),
    listAuditEvents: vi.fn(),
    canViewStatistics: vi.fn(),
    loginProviders: vi.fn(),
    groupProviders: vi.fn(),
    groupAssignments: vi.fn(),
    scopeAssignments: vi.fn(),
    adminAssignments: vi.fn(),
    verifiedUsers: vi.fn(),
  };
});

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  usePathname: () => mocks.pathname.current,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: "light", toggleMode: vi.fn() }),
}));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
  queueOperationSuccess: vi.fn(),
}));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: () => <header />,
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({
  DirectoryUserMenu: () => <div />,
}));
vi.mock("../src/app/statistics/statistics-dashboard", () => ({
  StatisticsDashboard: () => <div />,
}));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/admin/service", () => ({
  ADMIN_SCOPE_KEY: "weldall:administer",
  AdminDomainError: mocks.AdminDomainError,
  isAdminEmail: mocks.isAdminEmail,
  requireAdminUser: mocks.requireAdminUser,
  listUsers: mocks.listUsers,
  listResources: mocks.listResources,
  countVerifiedAdminEmails: (assignedEmails: string[], verifiedUserEmails: string[]) => {
    const verified = new Set(verifiedUserEmails.map((email) => email.toLowerCase()));
    return new Set(
      assignedEmails.map((email) => email.toLowerCase()).filter((email) => verified.has(email)),
    ).size;
  },
}));
vi.mock("@/server/machines/service", () => ({
  listMachineClients: mocks.listMachineClients,
  getMachineClient: vi.fn(),
}));
vi.mock("@/server/connectors/core/connections", () => ({ listConnections: mocks.listConnections }));
vi.mock("@/server/audit/service", () => ({ listAuditEvents: mocks.listAuditEvents }));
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
    loginProvider: { findMany: mocks.loginProviders },
    groupProvider: { findMany: mocks.groupProviders },
    groupScopeAssignment: { findMany: mocks.groupAssignments },
    emailScopeAssignment: { findMany: mocks.adminAssignments },
    user: { findMany: mocks.verifiedUsers },
  },
}));
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/app/_components/herocrumbs")>()),
  // The boundary names itself through an effect, which a static render cannot run, so recording the
  // title it hands the shell is what this render can prove. The shell turns that title into its h1
  // and the tab.
  HerocrumbsTitle: ({ title }: { title: string }) => {
    mocks.titles.push(title);
    return null;
  },
}));

import { AdminFrame } from "../src/app/_components/admin-frame";
import {
  AdminPageChrome,
  adminRouteTitle,
  applyDocumentTitle,
} from "../src/app/_components/herocrumbs";
import AdminNotFound from "../src/app/admin/not-found";
import AdminIndex from "../src/app/admin/page";
import StatisticsPage from "../src/app/statistics/page";

const PROVIDER = {
  enabled: true,
  encryptedClientSecret: "sealed",
  validatedAt: new Date("2026-01-01T00:00:00.000Z"),
  issuer: "https://identity.seibert.example",
  allowedEmailDomains: [],
};

const COLLECTIONS = [
  "assignments",
  "client-policies",
  "connections",
  "group-assignments",
  "login-providers",
  "machines",
  "resources",
  "skills",
  "users",
];

function countH1(html: string): number {
  return html.match(/<h1[\s>]/gu)?.length ?? 0;
}

function occurrences(html: string, phrase: string): number {
  return html.split(phrase).length - 1;
}

function renderAdminRoute(pathname: string) {
  mocks.pathname.current = pathname;
  mocks.titles.length = 0;
  const html = renderToStaticMarkup(
    <AdminFrame>
      <AdminPageChrome>
        <AdminNotFound />
      </AdminPageChrome>
    </AdminFrame>,
  );
  return { html, titles: [...mocks.titles] };
}

async function renderOverview(): Promise<string> {
  return renderToStaticMarkup(await AdminIndex());
}

async function renderStatistics(): Promise<string> {
  return renderToStaticMarkup(await StatisticsPage({ searchParams: Promise.resolve({}) }));
}

beforeEach(() => {
  mocks.pathname.current = "/admin";
  mocks.titles.length = 0;
  mocks.redirect.mockReset();
  mocks.getSession
    .mockReset()
    .mockResolvedValue({ user: { id: "user-alice", email: "alice@example.com" } });
  mocks.requireAdminUser
    .mockReset()
    .mockResolvedValue({ id: "user-alice", email: "alice@example.com" });
  mocks.isAdminEmail.mockReset().mockResolvedValue(true);
  mocks.listUsers.mockReset().mockResolvedValue({ items: [], total: 12 });
  mocks.listResources.mockReset().mockResolvedValue({ items: [], total: 3 });
  mocks.listMachineClients.mockReset().mockResolvedValue([{ id: "machine-1" }]);
  mocks.listConnections.mockReset().mockResolvedValue([{ id: "connection-1" }]);
  mocks.listAuditEvents.mockReset().mockResolvedValue({ items: [], total: 0 });
  mocks.canViewStatistics.mockReset().mockResolvedValue(false);
  mocks.loginProviders.mockReset().mockResolvedValue([PROVIDER]);
  mocks.groupProviders.mockReset().mockResolvedValue([{ enabled: true }]);
  mocks.groupAssignments.mockReset().mockResolvedValue([{ provider: { enabled: true } }]);
  mocks.scopeAssignments
    .mockReset()
    .mockResolvedValue([{ normalizedEmail: "person@seibert.example" }]);
  mocks.adminAssignments.mockReset().mockResolvedValue([{ normalizedEmail: "alice@example.com" }]);
  mocks.verifiedUsers.mockReset().mockResolvedValue([{ email: "alice@example.com" }]);
});

describe("R37: one admin 404 template", () => {
  it("names a missing machine Not found instead of the machine list", () => {
    const { html, titles } = renderAdminRoute("/admin/machines/does-not-exist");

    // The shell's own name for that address is the list; the boundary replaces it.
    expect(adminRouteTitle("/admin/machines/does-not-exist")).toBe("Machine clients");
    expect(titles).toEqual(["Not found"]);
    expect(countH1(html)).toBe(1);
    expect(html).not.toContain("Page not found");
  });

  it("writes Not found to the tab", () => {
    vi.stubGlobal("document", { title: "" });
    applyDocumentTitle("Not found");
    expect(document.title).toBe("Not found: Weldall");
    vi.unstubAllGlobals();
  });

  it.each(COLLECTIONS)("heads a missing %s with Not found and one heading", (collection) => {
    const { html, titles } = renderAdminRoute(`/admin/${collection}/does-not-exist`);

    expect(titles).toEqual(["Not found"]);
    expect(countH1(html)).toBe(1);
    expect(html).toContain(`Back to ${adminRouteTitle(`/admin/${collection}`)}`);
    expect(html).toContain(`href="/admin/${collection}"`);
    expect(html).toContain("Back to overview");
  });

  it("heads an address in no collection with Page not found and no list name", () => {
    const { html, titles } = renderAdminRoute("/admin/this-page-does-not-exist");

    expect(titles).toEqual([]);
    expect(countH1(html)).toBe(1);
    expect(html).toContain("Page not found");
    expect(html).not.toContain("Back to Machine clients");
  });
});

describe("R6: a finished installation says so", () => {
  it("says no setup step is outstanding when every step is done", async () => {
    const html = await renderOverview();

    expect(occurrences(html, "No setup step is outstanding.")).toBe(1);
  });

  it("does not say it while a step needs action", async () => {
    mocks.loginProviders.mockResolvedValue([]);

    expect(await renderOverview()).not.toContain("No setup step is outstanding.");
  });

  it("does not count an optional step or a test fixture as outstanding", async () => {
    mocks.groupProviders.mockResolvedValue([]);
    mocks.groupAssignments.mockResolvedValue([]);
    mocks.loginProviders.mockResolvedValue([
      { ...PROVIDER, issuer: "https://identity.seibert.localdev" },
    ]);

    const html = await renderOverview();

    expect(html).toContain("Optional");
    expect(html).toContain("No setup step is outstanding.");
  });

  it("does not claim it when a step could not be read", async () => {
    mocks.loginProviders.mockRejectedValue(new Error("the database is unreachable"));

    expect(await renderOverview()).not.toContain("No setup step is outstanding.");
  });
});

describe("R11: the statistics nav destination explains its refusal", () => {
  it("offers the grant link to an administrator who lacks the scope", async () => {
    // Alice holds weldall:administer but not weldall:statistics, so the nav offers Statistics and
    // the page it opens names the missing scope and the grant that fixes it.
    const html = await renderStatistics();

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(html).toContain("Statistics access required");
    expect(html).toContain("You hold weldall:administer, so you can grant it yourself.");
    expect(html).toContain('href="/admin/assignments/new?scope=weldall:statistics"');
    expect(html).toContain("Grant weldall:statistics in scope assignments");
  });
});
