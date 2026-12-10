import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  countScopes: vi.fn(),
  effectiveScopesFor: vi.fn(),
  findScopes: vi.fn(),
  getLogoUrls: vi.fn(),
  getSession: vi.fn(),
  redirect: vi.fn(),
  requireAdminUser: vi.fn(),
  adminAssignments: vi.fn(),
  verifiedUsers: vi.fn(),
}));

// The deployment holds five scopes and the signed-in viewer holds two of them.
const deployment = [
  { key: "expenses:read", description: "Read expenses" },
  { key: "expenses:write", description: "Write expenses" },
  { key: "payroll:admin", description: "Administer payroll" },
  { key: "payroll:read", description: "Read payroll" },
  { key: "weldall:administer", description: "Administer Weldall" },
];
const heldKeys = ["expenses:read", "expenses:write"];
const unheldScopes = deployment.filter((scope) => !heldKeys.includes(scope.key));

vi.mock("@weldall/db", () => ({
  STATISTICS_SCOPE_KEY: "weldall:statistics",
  db: {
    scope: { count: mocks.countScopes, findMany: mocks.findScopes },
    emailScopeAssignment: { findMany: mocks.adminAssignments },
    user: { findMany: mocks.verifiedUsers },
  },
}));
vi.mock("../src/server/policy/resources", () => ({
  effectiveScopesFor: mocks.effectiveScopesFor,
}));
vi.mock("../src/server/skills/service", () => ({ listVisibleSkillsForScopes: vi.fn() }));
vi.mock("../src/server/auth/auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("../src/server/branding", () => ({ getEffectiveCliLogoUrls: mocks.getLogoUrls }));
vi.mock("../src/server/admin/service", () => ({
  ADMIN_SCOPE_KEY: "weldall:administer",
  isAdminEmail: () => false,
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
vi.mock("../src/server/statistics/access", () => ({ canViewStatistics: vi.fn() }));
vi.mock("../src/server/statistics/service", () => ({ getUsageStatistics: vi.fn() }));
vi.mock("../src/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("../src/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, usePathname: () => "/scopes" }));
// The banner needs the Next router and the account menu; the list header under test does not, so
// the real module is loaded and only the banner is replaced.
vi.mock("../src/app/_components/directory-header", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/app/_components/directory-header")>()),
  DirectoryHeader: ({ children }: { children?: React.ReactNode }) => <header>{children}</header>,
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
vi.mock("../src/app/_components/statistics-dashboard", () => ({
  StatisticsDashboard: () => <p>statistics dashboard</p>,
}));
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => <main>{children}</main>,
}));

import { canViewStatistics } from "../src/server/statistics/access";
import AccessDeniedPage from "../src/app/access-denied/page";
import {
  ASSIGNMENTS_ROUTE,
  REQUEST_INSTRUCTION,
  requestAccessSentence,
} from "../src/app/_components/request-access";
import ScopesPage from "../src/app/scopes/page";
import StatisticsPage from "../src/app/statistics/page";

const viewer = "user@example.com";
const viewerId = "user-viewer";
const administrator = "admin@example.com";

beforeEach(() => {
  mocks.countScopes.mockReset().mockResolvedValue(deployment.length);
  mocks.effectiveScopesFor.mockReset().mockResolvedValue(heldKeys);
  // Answers out of the whole deployment, so a query that stopped restricting itself to the held
  // keys would render the unheld ones and break the absence assertions below.
  mocks.findScopes
    .mockReset()
    .mockImplementation(async ({ where }: { where: { key: { in: string[] } } }) =>
      deployment.filter((scope) => where.key.in.includes(scope.key)),
    );
  mocks.getLogoUrls.mockReset().mockResolvedValue({ light: "", dark: "" });
  mocks.getSession.mockReset().mockResolvedValue({ user: { id: viewerId, email: viewer } });
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.requireAdminUser.mockReset().mockRejectedValue(new Error("FORBIDDEN"));
  mocks.adminAssignments.mockReset().mockResolvedValue([{ normalizedEmail: administrator }]);
  mocks.verifiedUsers.mockReset().mockResolvedValue([{ email: administrator }]);
  vi.mocked(canViewStatistics).mockReset().mockResolvedValue(false);
});

async function renderScopesPage() {
  // The page's table reads its filter from the URL, which nuqs needs an adapter for.
  return renderToStaticMarkup(
    createElement(
      NuqsTestingAdapter,
      null,
      await ScopesPage({ searchParams: Promise.resolve({}) }),
    ),
  );
}

async function renderStatisticsPage() {
  return renderToStaticMarkup(await StatisticsPage({ searchParams: Promise.resolve({}) }));
}

/** The page's own sentence, so "one sentence" is checked on the paragraph and not on the markup. */
function sentenceParagraph(html: string): string {
  const sentence = /<p class="skill-detail-muted">([^<]*)<\/p>/u.exec(html)?.[1];
  if (sentence === undefined) throw new Error("the scopes page renders no sentence paragraph");
  return sentence;
}

/** What the live region announces, so the filter count is read from the status and not the table. */
function statusText(html: string): string {
  const status = /<p[^>]*role="status"[^>]*>([^<]*)<\/p>/u.exec(html)?.[1];
  if (status === undefined) throw new Error("the scopes page renders no status line");
  return status;
}

describe("scopes page copy", () => {
  it("states what it lists in one sentence, without asking for the page it is on", async () => {
    const html = await renderScopesPage();
    const sentence = sentenceParagraph(html);

    // The first sentence says what the table lists; nothing on the page asks to open it.
    expect(sentence.startsWith("The table lists the scopes you hold. ")).toBe(true);
    expect(sentence).toContain("You hold 2 of 5 scopes in this deployment.");
    expect(html).not.toContain("so I can open /scopes");
  });
});

describe("scopes page landmarks", () => {
  it("puts the heading, the qualifier and the table in one region, in that order", async () => {
    const html = await renderScopesPage();

    // One region, and it is named by the heading it holds: a second page-level section would put
    // two regions named "Scopes" in the tree and leave "go to the Scopes region" ambiguous.
    expect(html.match(/<section\b/gu) ?? []).toHaveLength(1);
    // One region named by the heading; the table takes the same name, which is the point.
    expect(html.match(/<section[^>]*aria-labelledby="directory-table-title"/gu) ?? []).toHaveLength(
      1,
    );
    expect(html).not.toMatch(/<section[^>]*aria-label="Scopes"/u);
    // One level-1 heading on the page, and it is the one the region and the table are named by.
    expect(html.match(/<h1\b/gu) ?? []).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*id="directory-table-title"[^>]*>Scopes<\/h1>/);
    // The table keeps the name the reader is told to look for.
    expect(html.match(/aria-label="Scopes table"/gu)).toHaveLength(1);

    const regionStart = html.indexOf("<section");
    const regionEnd = html.indexOf("</section>");
    const heading = html.indexOf("<h1");
    const qualifier = html.indexOf("The table lists the scopes you hold.");
    const status = html.indexOf('role="status"');
    const table = html.indexOf('aria-label="Scopes table"');

    // The heading meets the reader first, the qualifier sits under it, the live count follows the
    // rows, and the table is last. All of it is inside the one region.
    expect(heading).toBeGreaterThan(regionStart);
    expect(heading).toBeLessThan(qualifier);
    expect(qualifier).toBeLessThan(status);
    expect(status).toBeLessThan(table);
    expect(table).toBeLessThan(regionEnd);
  });

  it("announces what the search left behind in the status line", async () => {
    const html = await renderScopesPage();

    // The count comes from the rows the table renders, so it cannot report a list the table lacks.
    expect(statusText(html)).toBe("2 scopes in total.");
  });
});

describe("scopes page least privilege", () => {
  it("queries only the held keys and renders only those rows", async () => {
    const html = await renderScopesPage();

    expect(mocks.findScopes).toHaveBeenCalledWith(
      expect.objectContaining({ where: { key: { in: heldKeys } } }),
    );
    // Each held scope is a row: its key in the name column and its description beside it.
    for (const scope of heldKeys) {
      const row = deployment.find((entry) => entry.key === scope);
      if (!row) throw new Error(`the fixture has no scope ${scope}`);
      expect(html).toContain(`<code>${scope}</code>`);
      expect(html).toContain(row.description);
    }
  });

  it("renders no unheld scope key", async () => {
    const html = await renderScopesPage();

    expect(unheldScopes).toHaveLength(3);
    for (const scope of unheldScopes) {
      expect(html).not.toContain(scope.key);
    }
  });
});

describe("scopes page request block", () => {
  it("renders no request block and no grant link", async () => {
    const html = await renderScopesPage();

    expect(html).not.toContain("Please grant the");
    expect(html).not.toContain(REQUEST_INSTRUCTION);
    expect(html).not.toContain("Copy request");
    expect(html).not.toContain(ASSIGNMENTS_ROUTE);
  });

  it("keeps the request off the page for a reader who holds every scope", async () => {
    mocks.effectiveScopesFor.mockResolvedValue(deployment.map((scope) => scope.key));

    const html = await renderScopesPage();

    expect(sentenceParagraph(html)).toContain("You hold 5 of 5 scopes in this deployment.");
    for (const scope of deployment) {
      expect(html).toContain(scope.key);
    }
    expect(html).not.toContain("Please grant the");
  });
});

describe("denial granter branches", () => {
  it("links the assignment page for a reader holding welddall:administer", async () => {
    mocks.requireAdminUser.mockResolvedValue({ id: viewerId, email: viewer });

    const html = await renderStatisticsPage();

    expect(html).toContain("Statistics access required");
    expect(html).toContain("weldall:statistics");
    expect(html).toContain("You hold weldall:administer, so you can grant it yourself.");
    expect(html).toContain('href="/admin/assignments/new?scope=weldall:statistics"');
    expect(html).toContain("Grant weldall:statistics in scope assignments");
    // The granter is not told to ask themselves.
    expect(html).not.toContain("Please grant the");
    expect(html).not.toContain("a Weldall administrator");
  });

  it("keeps the copyable request for a reader without it", async () => {
    const html = await renderStatisticsPage();

    expect(html).toContain(
      requestAccessSentence({
        email: viewer,
        route: "/statistics",
        scopes: ["weldall:statistics"],
      }),
    );
    expect(html).toContain(REQUEST_INSTRUCTION);
    expect(html).not.toContain(ASSIGNMENTS_ROUTE);
  });

  it("asks the same guard on the access-denied surface, which keeps the request", async () => {
    const html = renderToStaticMarkup(await AccessDeniedPage());

    expect(mocks.requireAdminUser).toHaveBeenCalledWith(viewerId);
    expect(html).toContain(
      requestAccessSentence({
        email: viewer,
        route: "/admin",
        scopes: ["weldall:administer"],
      }),
    );
    expect(html).not.toContain(ASSIGNMENTS_ROUTE);
    expect(html).not.toContain(administrator);
  });
});
