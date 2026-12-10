import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const paths = vi.hoisted(() => ({ requested: "/this-route-does-not-exist" }));

const mocks = vi.hoisted(() => ({
  adminAssignments: vi.fn(),
  countScopes: vi.fn(),
  getLogoUrls: vi.fn(),
  getSession: vi.fn(),
  listScopes: vi.fn(),
  palette: [] as Array<Record<string, unknown>>,
  redirect: vi.fn(),
  requireAdminUser: vi.fn(),
  verifiedUsers: vi.fn(),
}));

vi.mock("@weldall/db", () => ({
  STATISTICS_SCOPE_KEY: "weldall:statistics",
  db: {
    emailScopeAssignment: { findMany: mocks.adminAssignments },
    user: { findMany: mocks.verifiedUsers },
  },
}));
vi.mock("../src/server/admin/service", () => ({
  ADMIN_SCOPE_KEY: "weldall:administer",
  isAdminEmail: async () => false,
  requireAdminUser: mocks.requireAdminUser,
  // The real helper lowercases both sides; the count only decides the fresh-install copy.
  countVerifiedAdminEmails: (assigned: string[], verified: string[]) => {
    const verifiedEmails = new Set(verified.map((address) => address.trim().toLowerCase()));
    return new Set(
      assigned
        .map((address) => address.trim().toLowerCase())
        .filter((address) => verifiedEmails.has(address)),
    ).size;
  },
}));
vi.mock("../src/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("../src/server/branding", () => ({ getEffectiveCliLogoUrls: mocks.getLogoUrls }));
vi.mock("../src/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("../src/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("../src/server/statistics/access", () => ({ canViewStatistics: async () => false }));
vi.mock("../src/server/statistics/service", () => ({ getUsageStatistics: async () => null }));
vi.mock("../src/server/directory/search", () => ({
  countDirectoryScopes: mocks.countScopes,
  listDirectoryScopes: mocks.listScopes,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  usePathname: () => paths.requested,
  useRouter: () => ({ push: vi.fn() }),
}));
// The palette is captured rather than mounted: its empty state is a prop, and the props are the
// contract this test reads.
vi.mock("@astryxdesign/core/CommandPalette", () => ({
  CommandPalette: (props: Record<string, unknown>) => {
    mocks.palette.push(props);
    return null;
  },
  CommandPaletteInput: () => null,
}));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children?: ReactNode }) => <header>{children}</header>,
  DirectoryListHeader: ({
    children,
    qualifier,
    title,
  }: {
    children?: ReactNode;
    qualifier: string;
    title: string;
  }) => (
    <section aria-labelledby="directory-table-title">
      <h1 id="directory-table-title">{title}</h1>
      <p>{qualifier}</p>
      {children}
    </section>
  ),
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
vi.mock("../src/app/_components/directory-table", () => ({
  ScopeDirectoryTable: ({ scopes }: { scopes: { key: string }[] }) => (
    <section aria-labelledby="directory-table-title">
      <h1 id="directory-table-title">Scopes</h1>
      {scopes.map((scope) => (
        <p key={scope.key}>{scope.key}</p>
      ))}
    </section>
  ),
}));
vi.mock("../src/app/_components/statistics-dashboard", () => ({
  StatisticsDashboard: () => <p>statistics dashboard</p>,
}));

import NotFound from "../src/app/not-found";
import {
  DirectoryPrimitiveSearch,
  SEARCH_EMPTY_TEXT,
} from "../src/app/_components/directory-primitive-search";
import ScopesPage from "../src/app/scopes/page";
import StatisticsPage from "../src/app/statistics/page";

const SCOPES_SENTENCE = "The table lists the scopes you hold.";
const STATISTICS_REQUIREMENT = "An administrator must grant it before you can see statistics.";

beforeEach(() => {
  mocks.palette.length = 0;
  mocks.countScopes.mockReset().mockResolvedValue(5);
  mocks.listScopes
    .mockReset()
    .mockResolvedValue([{ key: "expenses:read", description: "Read expenses" }]);
  mocks.getLogoUrls.mockReset().mockResolvedValue({ light: "", dark: "" });
  mocks.getSession
    .mockReset()
    .mockResolvedValue({ user: { id: "user-viewer", email: "user@example.com" } });
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.requireAdminUser.mockReset().mockRejectedValue(new Error("FORBIDDEN"));
  mocks.adminAssignments.mockReset().mockResolvedValue([{ normalizedEmail: "admin@example.com" }]);
  mocks.verifiedUsers.mockReset().mockResolvedValue([{ email: "admin@example.com" }]);
});

async function renderStatisticsPage() {
  return renderToStaticMarkup(await StatisticsPage({ searchParams: Promise.resolve({}) }));
}

async function renderScopesPage() {
  return renderToStaticMarkup(await ScopesPage({ searchParams: Promise.resolve({}) }));
}

/** The 404 renders the async public shell, so it goes through the streaming renderer. */
async function renderNotFound() {
  const stream = await renderToReadableStream(<NotFound />);
  await stream.allReady;
  return new Response(stream).text();
}

/** How many times a phrase appears, so "once" is counted on the page and not assumed. */
function occurrences(html: string, phrase: string): number {
  return html.split(phrase).length - 1;
}

describe("H31 the statistics denial states the requirement once", () => {
  it("names the missing scope and who grants it, and says it once", async () => {
    const html = await renderStatisticsPage();

    expect(html).toContain("Statistics access required");
    expect(html).toContain("weldall:statistics");
    expect(occurrences(html, STATISTICS_REQUIREMENT)).toBe(1);
    expect(
      occurrences(html, "Your verified email does not have the weldall:statistics scope."),
    ).toBe(1);
  });

  it("leaves the self-grant policy question off the page", async () => {
    const html = await renderStatisticsPage();

    // The page neither invites a self-grant nor links the assignment page: who may grant a
    // read-only scope is a product decision, not a sentence on the denial.
    expect(html).not.toContain("grant it yourself");
    expect(html).not.toContain("Grant weldall:statistics in scope assignments");
    expect(html).not.toContain('href="/admin/assignments"');
  });
});

describe("H38 the scopes sentence follows the page heading", () => {
  it("puts the heading first and the sentence under it, once", async () => {
    const html = await renderScopesPage();
    const firstHeading = html.indexOf("<h1");
    const sentence = html.indexOf(SCOPES_SENTENCE);

    expect(firstHeading).toBeGreaterThan(-1);
    // The heading names the region first; the qualifier sits under it, before the table.
    expect(firstHeading).toBeLessThan(sentence);
    expect(occurrences(html, SCOPES_SENTENCE)).toBe(1);
  });
});

describe("H37 the empty search is a sentence", () => {
  it("replaces the component library's term with what the search covers", () => {
    renderToStaticMarkup(<DirectoryPrimitiveSearch />);
    const [palette] = mocks.palette;

    expect(palette?.emptyBootstrapText).toBe(SEARCH_EMPTY_TEXT);
    expect(SEARCH_EMPTY_TEXT).not.toContain("No accessible primitives");
    expect(SEARCH_EMPTY_TEXT).toContain("skills");
    expect(SEARCH_EMPTY_TEXT).toContain("resources");
    expect(SEARCH_EMPTY_TEXT).toContain("scopes");
  });
});

describe("H36 the 404 names the address and the missing-scope cause", () => {
  it("prints the requested path", async () => {
    const html = await renderNotFound();

    expect(html).toMatch(new RegExp(`<code[^>]*>${paths.requested}</code>`, "u"));
  });

  it("links the scopes page for the missing-scope cause", async () => {
    const html = await renderNotFound();

    expect(html).toContain("Page not found");
    expect(html).toContain("A missing scope hides a skill");
    expect(html).toContain('href="/scopes"');
    expect(html).toContain('href="/skills"');
  });
});
