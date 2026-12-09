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
}));

// Two resources, each with its own internal address and two human scope descriptions.
const resources = [
  {
    key: "crm",
    name: "Customer CRM",
    resourceIdentifier: "https://crm.seibert.localdev/api",
    scopes: [
      { scope: { key: "crm:read", description: "Read customer and opportunity records." } },
      { scope: { key: "crm:write", description: "Create and update customer records." } },
    ],
  },
  {
    key: "expenses",
    name: "Expense Service",
    resourceIdentifier: "https://expenses.seibert.localdev/api",
    scopes: [
      { scope: { key: "expenses:read", description: "Read expense reports." } },
      { scope: { key: "expenses:submit", description: "Submit expense reports." } },
    ],
  },
];

// The viewer holds one scope on the CRM resource and none on the expense service.
const heldKeys = ["crm:read"];
const viewer = "user@example.com";

vi.mock("@weldall/db", () => ({
  db: { downstreamResource: { findMany: mocks.findResources } },
}));
vi.mock("../src/server/policy/resources", () => ({
  effectiveScopesFor: mocks.effectiveScopesFor,
}));
vi.mock("../src/server/auth/auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("../src/server/branding", () => ({ getEffectiveCliLogoUrls: mocks.getLogoUrls }));
vi.mock("../src/server/admin/service", () => ({ isAdminEmail: mocks.isAdminEmail }));
vi.mock("../src/server/statistics/access", () => ({
  canViewStatistics: mocks.canViewStatistics,
}));
vi.mock("../src/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("../src/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children?: React.ReactNode }) => <header>{children}</header>,
}));

import ResourcesPage from "../src/app/resources/page";

beforeEach(() => {
  mocks.canViewStatistics.mockReset().mockResolvedValue(false);
  mocks.effectiveScopesFor.mockReset().mockResolvedValue(heldKeys);
  // Answers out of the whole deployment, so a page that stopped projecting would render the
  // addresses and break the absence assertions below.
  mocks.findResources.mockReset().mockResolvedValue(resources);
  mocks.getLogoUrls.mockReset().mockResolvedValue({ light: "", dark: "" });
  mocks.getSession.mockReset().mockResolvedValue({ user: { id: "user-viewer", email: viewer } });
  mocks.isAdminEmail.mockReset().mockResolvedValue(false);
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
});

async function renderResourcesPage(query: { resource?: string } = {}) {
  return renderToStaticMarkup(await ResourcesPage({ searchParams: Promise.resolve(query) }));
}

describe("resources page list", () => {
  it("lists every resource by name and description, with availability and no internal address", async () => {
    const html = await renderResourcesPage();

    expect(html).toContain("Customer CRM");
    expect(html).toContain("Read customer and opportunity records.");
    expect(html).toContain("Expense Service");
    expect(html).toContain("Read expense reports.");
    expect(html).toContain("Available");
    expect(html).toContain("Locked");

    // The old table published the identifier column to every signed-in reader.
    expect(html).not.toContain("Resource identifier");
    expect(html).not.toContain("seibert.localdev");
    expect(html).not.toContain("https://");
  });

  it("names the table and announces how many resources it lists", async () => {
    const html = await renderResourcesPage();

    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Resources table"');
    expect(html).toContain('<table aria-label="Resources table"');
    expect(html).toContain('role="status"');
    expect(html).toContain("2 resources in total.");
  });
});

describe("resources page detail", () => {
  it("links each row to its own detail view", async () => {
    const html = await renderResourcesPage();

    expect(html).toContain('href="/resources?resource=crm"');
    expect(html).toContain('href="/resources?resource=expenses"');
  });

  it("shows the internal address on the detail of a resource the viewer holds a scope on", async () => {
    const html = await renderResourcesPage({ resource: "crm" });

    expect(html).toContain("https://crm.seibert.localdev/api");
    // The other resource's address stays out even though the detail view is open.
    expect(html).not.toContain("https://expenses.seibert.localdev/api");
  });

  it("keeps the internal address off the detail of a resource the viewer cannot reach", async () => {
    const html = await renderResourcesPage({ resource: "expenses" });

    expect(html).not.toContain("seibert.localdev");
    expect(html).toContain("Missing scopes: expenses:read, expenses:submit.");
  });

  it("lets an administrator read the address without holding a scope on the resource", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);

    const html = await renderResourcesPage({ resource: "expenses" });

    expect(html).toContain("https://expenses.seibert.localdev/api");
  });
});
