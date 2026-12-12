import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  canViewStatistics: vi.fn(),
  effectiveScopesFor: vi.fn(),
  findResources: vi.fn(),
  getLogoUrls: vi.fn(),
  getSession: vi.fn(),
  isAdminEmail: vi.fn(),
  redirect: vi.fn(),
  requireAdminUser: vi.fn(),
}));

// Three shapes a reader meets: a resource they hold in part, one they hold none of, and one they
// hold whole. The partial one is the finding: "Available to you" alone read as full access.
const resources = [
  {
    key: "crm",
    name: "Customer CRM",
    resourceIdentifier: "https://crm.example.test/api",
    scopes: [
      { scope: { key: "crm:read", description: "Read customer records." } },
      { scope: { key: "crm:write", description: "Create and update customer records." } },
    ],
  },
  {
    key: "expenses",
    name: "Expense Service",
    resourceIdentifier: "https://expenses.example.test/api",
    scopes: [
      { scope: { key: "expenses:read", description: "Read expense reports." } },
      { scope: { key: "expenses:submit", description: "Submit expense reports." } },
    ],
  },
  {
    key: "contracts",
    name: "Contract Service",
    resourceIdentifier: "https://contracts.example.test/api",
    scopes: [{ scope: { key: "contracts:read", description: "Read contracts." } }],
  },
];

const viewer = "viewer@example.com";
const heldKeys = ["crm:read", "contracts:read"];

vi.mock("@weldall/db", () => ({
  db: { downstreamResource: { findMany: mocks.findResources } },
}));
vi.mock("@/server/policy/resources", () => ({
  effectiveScopesFor: mocks.effectiveScopesFor,
}));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/branding", () => ({ getEffectiveCliLogoUrls: mocks.getLogoUrls }));
vi.mock("@/server/admin/service", () => ({
  isAdminEmail: mocks.isAdminEmail,
  requireAdminUser: mocks.requireAdminUser,
}));
vi.mock("@/server/statistics/access", () => ({
  canViewStatistics: mocks.canViewStatistics,
}));
vi.mock("@/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("@/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children?: React.ReactNode }) => <header>{children}</header>,
}));
// The admin list is a client component with its own queries; this file checks the labelling
// around it and the public list's rows.
vi.mock("../src/app/admin/resources/resources-table", () => ({
  ResourcesTable: () => <p>Resources table</p>,
}));

import AdminResourcesPage from "../src/app/admin/resources/page";
import ResourcesPage, { HOLDINGS_RULE, HOLDINGS_SCOPE } from "../src/app/resources/page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.canViewStatistics.mockResolvedValue(false);
  mocks.effectiveScopesFor.mockResolvedValue(heldKeys);
  mocks.findResources.mockResolvedValue(resources);
  mocks.getLogoUrls.mockResolvedValue({ dark: "", light: "" });
  mocks.getSession.mockResolvedValue({ user: { email: viewer, id: "user-viewer" } });
  mocks.isAdminEmail.mockResolvedValue(false);
  // A reader who can grant: the same guard /statistics asks.
  mocks.requireAdminUser.mockResolvedValue({ email: viewer, id: "user-viewer" });
  mocks.redirect.mockImplementation(() => {
    throw new Error("redirect");
  });
});

/** Text as a reader sees it: tags removed, escapes undone, whitespace collapsed. */
function readableText(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function publicHtml(): Promise<string> {
  return renderToStaticMarkup(await ResourcesPage({ searchParams: Promise.resolve({}) }));
}

function adminHtml(): string {
  return renderToStaticMarkup(<AdminResourcesPage />);
}

/** One row of the public table, from its id to the end of its cells. */
function rowHtml(html: string, key: string): string {
  const start = html.indexOf(`id="directory-row-${key}"`);
  if (start < 0) throw new Error(`no row ${key} in the resources table`);
  return html.slice(start, html.indexOf("</tr>", start));
}

/** One row's "Your access" cell: the surface the count and the grant line have to hold on. */
function accessCell(html: string, key: string): string {
  const cells = rowHtml(html, key).split("<td");
  return readableText(cells[cells.length - 1] ?? "");
}

/** The `scope` keys a link carries, read the way the browser and the form read them. */
function scopeKeysIn(href: string): string[] {
  return new URL(href.replaceAll("&amp;", "&"), "https://weldall.test").searchParams.getAll(
    "scope",
  );
}

describe("S12: the count says what it covers, so it is not read as the whole access", () => {
  it("states whose holdings it prints and where the complete set is", async () => {
    const html = readableText(await publicHtml());

    expect(html).toContain(HOLDINGS_RULE);
    expect(html).toContain("The scopes on this page are yours");
    // A resource publishes a slice of the scopes a person can hold, and the page says so.
    expect(html).toContain(HOLDINGS_SCOPE);
    expect(html).toContain("the Scopes page lists every scope you hold");
  });
});

describe("S20: a partially held resource states the fraction", () => {
  it("prints how many of a resource's scopes the reader holds", async () => {
    const cell = accessCell(await publicHtml(), "crm");

    expect(cell).toContain("You hold 1 of 2 scopes this resource publishes.");
    // The residue the finding measured: one held scope read as full access.
    expect(cell).not.toContain("all 2 scopes");
    expect(cell).toContain("Available to you");
  });

  it("says none and all in words rather than printing a bare zero or fraction", async () => {
    const html = await publicHtml();

    expect(accessCell(html, "expenses")).toContain(
      "You hold none of the 2 scopes this resource publishes.",
    );
    expect(accessCell(html, "contracts")).toContain(
      "You hold the one scope this resource publishes.",
    );
  });
});

describe("S47: a resource held in part offers the grant line for the rest", () => {
  it("offers the scopes the reader is still missing, and only those", async () => {
    const html = await publicHtml();
    const cell = accessCell(html, "crm");
    const href = /href="([^"]*assignments\/new[^"]*)"/.exec(rowHtml(html, "crm"));

    expect(cell).toContain("Grant crm:write in scope assignments");
    expect(href).not.toBeNull();
    // The held scope is not asked for again: a grant line names what the reader lacks.
    expect(scopeKeysIn(href?.[1] ?? "")).toEqual(["crm:write"]);
  });

  it("keeps the whole missing set on a resource the reader holds none of", async () => {
    const cell = accessCell(await publicHtml(), "expenses");

    expect(cell).toContain("Grant expenses:read, expenses:submit in scope assignments");
  });

  it("offers nothing on a resource the reader holds whole", async () => {
    const cell = accessCell(await publicHtml(), "contracts");

    expect(cell).not.toContain("Grant");
    expect(cell).toContain("You hold the one scope this resource publishes.");
  });

  it("offers no grant line to a reader who cannot grant", async () => {
    mocks.requireAdminUser.mockRejectedValue(new Error("FORBIDDEN"));

    const cell = accessCell(await publicHtml(), "crm");

    expect(cell).not.toContain("Grant");
    // The fraction stands on its own: the count is not a promise of a grant.
    expect(cell).toContain("You hold 1 of 2 scopes this resource publishes.");
  });
});

describe("the admin list labels the same count the same way", () => {
  it("prints the shared rule and names its own markers as the reader's", () => {
    const html = readableText(adminHtml());

    expect(html).toContain(HOLDINGS_RULE);
    expect(html).toContain(HOLDINGS_SCOPE);
    // The per-scope markers the admin list prints, said to be the reader's own holdings.
    expect(html).toContain("Held means you hold the scope and Not held means you do not");
  });

  it("prints the identical rule on both pages, so neither can drift from the other", async () => {
    const [publicText, adminText] = [readableText(await publicHtml()), readableText(adminHtml())];

    for (const rule of [HOLDINGS_RULE, HOLDINGS_SCOPE]) {
      expect(publicText).toContain(rule);
      expect(adminText).toContain(rule);
    }
  });
});
