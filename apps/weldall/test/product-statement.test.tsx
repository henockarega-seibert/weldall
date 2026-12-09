import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VisibleApp } from "../src/server/apps/service";
import type { VisibleSkill } from "../src/server/skills/service";

const mocks = vi.hoisted(() => ({
  installationCompleted: vi.fn(),
  publicLoginProviders: vi.fn(),
  listVisibleSkills: vi.fn(),
  listVisibleApps: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../src/server/admin/service", () => ({ isAdminEmail: async () => false }));
vi.mock("../src/server/auth/auth", () => ({
  auth: {
    api: { getSession: async () => ({ user: { id: "user-1", email: "sam@example.com" } }) },
  },
}));
vi.mock("../src/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("../src/server/skills/appearance-icons", () => ({
  resolveLucideIconNode: async () => null,
}));
vi.mock("../src/server/skills/brand-icons", () => ({ resolveBrandIcon: () => null }));
vi.mock("../src/server/skills/catalogs", () => ({ refreshDueCatalogs: async () => {} }));
vi.mock("../src/server/skills/retrieval-metrics", () => ({
  getSkillRetrievalCountsBySlugs: async () => ({}),
}));
vi.mock("../src/server/skills/service", () => ({ listVisibleSkills: mocks.listVisibleSkills }));
vi.mock("../src/server/agents/service", () => ({
  agentsOffered: async () => false,
  listVisibleAgents: async () => ({ items: [], total: 0 }),
}));
vi.mock("../src/server/apps/service", () => ({
  appsOffered: async () => false,
  listVisibleApps: mocks.listVisibleApps,
  ownerLabel: () => "",
  reviewDueSoon: () => false,
}));
vi.mock("../src/server/statistics/access", () => ({ canViewStatistics: async () => false }));
vi.mock("../src/server/auth/login-service", () => ({
  installationCompleted: mocks.installationCompleted,
  publicLoginProviders: mocks.publicLoginProviders,
  firstProviderId: () => "00000000-0000-4000-8000-000000000001",
  callbackUrl: (id: string) => `https://weldall.example.com/api/auth/callback/${id}`,
}));
vi.mock("../src/server/auth/oidc-credentials", () => ({ setupConfigurationIssues: () => [] }));
vi.mock("../src/app/login/login-options", () => ({ LoginOptions: () => null }));
vi.mock("../src/app/_components/appearance-sequence", () => ({
  AppearanceSequence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children: React.ReactNode }) => <header>{children}</header>,
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));

import Login from "../src/app/login/page";
import Setup from "../src/app/setup/page";
import AppsPage from "../src/app/apps/page";
import SkillsPage from "../src/app/skills/page";

const skill: VisibleSkill = {
  slug: "invoice-triage",
  title: "Invoice triage",
  preview: "Sorts incoming invoices.",
  requiredScopes: [],
  visibility: "DEFAULT",
  available: true,
  missingScopes: [],
  updatedAt: "2026-01-02T00:00:00.000Z",
  source: { type: "admin" },
};

/** One app as the apps page lists it. */
const app: VisibleApp = {
  id: "git.invoice-triage",
  sourceId: "invoice-triage",
  name: "Invoice triage",
  description: "Sorts incoming invoices.",
  own: true,
  hasOwner: true,
  ownerName: "Sam Rivera",
  scopes: ["expenses:read"],
  repository: { name: "org/invoice-triage", url: "https://git.example.com/org/invoice-triage" },
  url: "https://invoice-triage.example.com",
  revision: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  expiresAt: "2027-01-01T00:00:00.000Z",
  expired: false,
  expiringSoonDays: null,
  source: { type: "resource", key: "git", name: "Git" },
};

/** The skills grid reads its query from the URL, as it does in the browser. */
const withDirectoryQuery = (element: React.ReactElement) =>
  createElement(NuqsTestingAdapter, null, element);

const readableText = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listVisibleSkills.mockResolvedValue({ items: [skill] });
  mocks.listVisibleApps.mockResolvedValue({ items: [app] });
  mocks.installationCompleted.mockResolvedValue(true);
  mocks.publicLoginProviders.mockResolvedValue([]);
});

describe("the catalogue says what Weldall is", () => {
  it("states the product in one sentence before it shows the skills", async () => {
    const html = renderToStaticMarkup(withDirectoryQuery(await SkillsPage()));
    const statement = html.indexOf("Weldall is the access layer");

    expect(readableText(html)).toContain(
      "Weldall is the access layer between your agents and your company's APIs: it publishes the skills those agents can use and decides which scopes each person, group and machine holds.",
    );
    // Before the grid, not after it.
    expect(statement).toBeGreaterThan(-1);
    expect(statement).toBeLessThan(html.indexOf('class="skill-directory-layout"'));
  });
});

describe("setup and login are configuration, not the product", () => {
  it("says on setup that this page configures the deployment and the catalogue is what opens", async () => {
    mocks.installationCompleted.mockResolvedValue(false);

    const text = readableText(
      renderToStaticMarkup(await Setup({ searchParams: Promise.resolve({}) })),
    );

    expect(text).toContain(
      "There is no guided first-run wizard, and this page is not the product: it configures the deployment.",
    );
    expect(text).toContain("Weldall then opens the skills catalogue to everyone who signs in.");
  });

  it("says on login that signing in opens the catalogue and nothing is configured there", async () => {
    const text = readableText(
      renderToStaticMarkup(await Login({ searchParams: Promise.resolve({}) })),
    );

    expect(text).toContain("Signing in opens the skills catalogue.");
    expect(text).toContain(
      "There is no guided first-run setup, and nothing is configured here: setup happens once on the setup page and in the admin area.",
    );
  });
});

describe("apps say what they act with and that no approval is kept", () => {
  const renderApps = async () =>
    readableText(renderToStaticMarkup(withDirectoryQuery(await AppsPage())));

  it("says an app acts with the reader's scopes", async () => {
    expect(await renderApps()).toContain(
      "An app acts with your scopes. It is published with a set of scopes; you see it because you hold one of them, and it can do nothing beyond them.",
    );
  });

  it("says no approval is stored and there is nothing to withdraw", async () => {
    const text = await renderApps();

    expect(text).toContain(
      "Weldall keeps no approval record for an app: nothing here says you agreed to one, and there is nothing to withdraw.",
    );
    expect(text).toContain("A card's review date comes from the resource and records no approval.");
  });

  it("does not describe a consent record the product does not keep", async () => {
    expect((await renderApps()).toLowerCase()).not.toContain("consent");
  });
});
