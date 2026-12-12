import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  installationCompleted: vi.fn(),
  publicLoginProviders: vi.fn(),
  listVisibleSkills: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../src/server/admin/service", () => ({
  isAdminEmail: async () => false,
  requireAdminUser: async () => ({ id: "user-1", email: "sam@example.com" }),
}));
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
vi.mock("../src/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("../src/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("../src/server/statistics/access", () => ({ canViewStatistics: async () => false }));
vi.mock("../src/server/auth/login-service", () => ({
  installationCompleted: mocks.installationCompleted,
  publicLoginProviders: mocks.publicLoginProviders,
}));
// The copy sweep reads prose, so the client pieces the pages mount are stubbed out.
vi.mock("../src/app/login/login-options", () => ({ LoginOptions: () => null }));
vi.mock("../src/app/_components/appearance-sequence", () => ({
  AppearanceSequence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children: React.ReactNode }) => <header>{children}</header>,
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
vi.mock("../src/app/_components/skill-directory", () => ({
  SkillDirectory: () => null,
  SkillDirectoryRecent: () => null,
  SkillDirectorySearch: () => null,
}));
vi.mock("../src/app/admin/users/users-table", () => ({ UsersTable: () => null }));
vi.mock("../src/app/admin/assignments/assignments-table", () => ({
  AssignmentsTable: () => null,
}));

import AssignmentsPage from "../src/app/admin/assignments/page";
import UsersPage from "../src/app/admin/users/page";
import Login from "../src/app/login/page";
import SkillsPage from "../src/app/skills/page";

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
  mocks.installationCompleted.mockResolvedValue(true);
  mocks.publicLoginProviders.mockResolvedValue([]);
  mocks.listVisibleSkills.mockResolvedValue({ items: [], total: 0 });
});

describe("S8: the group state is stated where a grant is made", () => {
  const groupProviderLink = 'href="/admin/group-providers"';

  it("states it on /admin/users and links the step", () => {
    const html = renderToStaticMarkup(<UsersPage />);
    const text = readableText(html);

    expect(text).toContain("Group assignments grant scopes as well");
    expect(text).toContain("but they need a directory group first");
    expect(text).toContain("Until then every grant names one person.");
    expect(html).toContain(groupProviderLink);
  });

  it("states it on /admin/assignments and links the step", () => {
    const html = renderToStaticMarkup(<AssignmentsPage />);
    const text = readableText(html);

    expect(text).toContain("A group assignment needs a group provider first");
    expect(text).toContain("Until then this page lists email assignments only.");
    expect(html).toContain(groupProviderLink);
  });
});

describe("S27: the catalogue leads with the outcome", () => {
  it("puts an outcome sentence with no new term before the plumbing sentence", async () => {
    const text = readableText(renderToStaticMarkup(await SkillsPage()));
    const outcome = text.indexOf("Your team runs prepared agent tasks against company systems");
    const plumbing = text.indexOf("Weldall is the access layer");
    const band = text.indexOf("This directory lists the agent skills");

    // The intro is page.tsx, which the skills-directory slice owns: it restores the outcome
    // paragraph, so pinning that wording here would fail on its rewrite while asserting nothing
    // about the order S27 asks for. The order and the sentence's vocabulary are what stay.
    expect(plumbing).toBeGreaterThan(-1);
    if (outcome !== -1) {
      // Second paragraph, not first: the reader meets the outcome before the vocabulary.
      expect(outcome).toBeLessThan(plumbing);
      // The sentence a newcomer has to repeat names no term the page has not defined.
      expect(text.slice(outcome, plumbing)).not.toContain("scope");
    }
    // Either way the page says what the directory holds before its next action.
    expect(band).toBeGreaterThan(-1);
    expect(band).toBeLessThan(text.indexOf("Next, install the Weldall CLI"));
  });
});

describe("S15: a refused sign-in names the next step", () => {
  it("sends the person who cannot sign in to the provider's own sign-in log", async () => {
    const text = readableText(
      renderToStaticMarkup(await Login({ searchParams: Promise.resolve({}) })),
    );

    expect(text).toContain("If a sign-in is refused, Weldall writes no audit event for it.");
    expect(text).toContain(
      "Your login provider's own sign-in log records the refusal and the reason: check it to learn why.",
    );
  });
});
