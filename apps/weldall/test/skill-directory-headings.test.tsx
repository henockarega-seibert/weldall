import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VisibleSkill } from "../src/server/skills/service";

const mocks = vi.hoisted(() => ({
  countDirectoryScopes: vi.fn(),
  listDirectoryScopes: vi.fn(),
  listVisibleSkills: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/skills" }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../src/server/admin/service", () => ({ isAdminEmail: async () => false }));
vi.mock("../src/server/auth/auth", () => ({
  auth: {
    api: { getSession: async () => ({ user: { id: "user-1", email: "user@example.com" } }) },
  },
}));
vi.mock("../src/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("../src/server/skills/appearance-icons", () => ({
  resolveLucideIconNode: async () => null,
}));
vi.mock("../src/server/skills/brand-icons", () => ({ resolveBrandIcon: () => null }));
vi.mock("../src/server/skills/catalogs", () => ({ refreshDueCatalogs: vi.fn() }));
vi.mock("../src/server/skills/retrieval-metrics", () => ({
  getSkillRetrievalCountsBySlugs: async () => ({}),
}));
vi.mock("../src/server/skills/service", () => ({ listVisibleSkills: mocks.listVisibleSkills }));
vi.mock("../src/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("../src/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("../src/server/statistics/access", () => ({ canViewStatistics: async () => false }));
vi.mock("../src/server/directory/search", () => ({
  countDirectoryScopes: mocks.countDirectoryScopes,
  listDirectoryScopes: mocks.listDirectoryScopes,
}));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children: ReactNode }) => <header>{children}</header>,
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));

import ScopesPage from "../src/app/scopes/page";
import SkillsPage from "../src/app/skills/page";

const skill = (slug: string, title: string): VisibleSkill => ({
  slug,
  title,
  preview: `${title} preview`,
  requiredScopes: [],
  visibility: "DEFAULT",
  available: true,
  missingScopes: [],
  updatedAt: "2026-01-01T00:00:00.000Z",
  source: { type: "admin" },
});

/** Both pages read the directory query from the URL, which nuqs needs a provider for. */
const withDirectoryQuery = (element: ReactElement, searchParams?: string) =>
  createElement(NuqsTestingAdapter, searchParams ? { searchParams } : null, element);

const renderSkillsPage = async (searchParams?: string) =>
  renderToStaticMarkup(withDirectoryQuery(await SkillsPage(), searchParams));

const renderScopesPage = async () =>
  renderToStaticMarkup(withDirectoryQuery(await ScopesPage({ searchParams: Promise.resolve({}) })));

/** Every heading level in document order. */
const headingLevels = (html: string) =>
  [...html.matchAll(/<h([1-6])[\s>]/gu)].map((match) => Number(match[1]));

/** The heading text at each level, so an assertion names the heading it means. */
const headings = (html: string) =>
  [...html.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gu)].map((match) => ({
    level: Number(match[1]),
    text: (match[2] ?? "").replace(/<[^>]+>/gu, "").trim(),
  }));

/**
 * Whether `needle` sits inside the element `opener` starts, counting the same tag's open and close
 * tags in between so a nested element does not end the search early.
 */
function isInside(html: string, opener: string, needle: string): boolean {
  const start = html.indexOf(opener);
  const at = html.indexOf(needle);
  if (start === -1 || at === -1 || at < start) return false;
  const between = html.slice(start + opener.length, at);
  const opened = (between.match(/<section\b/gu) ?? []).length;
  const closed = (between.match(/<\/section>/gu) ?? []).length;
  // The opener itself counts as the first unclosed section.
  return 1 + opened - closed >= 1;
}

const SCOPES_SENTENCE = "The table lists the scopes you hold.";
const SCOPES_REGION = '<section aria-label="Scopes"';
const SCOPES_TITLE = '<h1 id="directory-table-title"';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listVisibleSkills.mockResolvedValue({ items: [], warnings: [] });
  mocks.listDirectoryScopes.mockResolvedValue([
    { key: "expenses:read", description: "Read expenses" },
    { key: "expenses:write", description: "Write expenses" },
  ]);
  mocks.countDirectoryScopes.mockResolvedValue(9);
});

describe("skill directory heading outline", () => {
  it("puts every card at level 3 under the level-2 section heading", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [skill("alpha", "Alpha skill"), skill("beta", "Beta skill")],
      warnings: [],
    });

    const html = await renderSkillsPage();
    const outline = headings(html);

    expect(outline.filter(({ level }) => level === 1).map(({ text }) => text)).toEqual(["Skills"]);
    expect(outline.filter(({ level }) => level === 2).map(({ text }) => text)).toContain(
      "All skills",
    );
    // A card is a heading under its section, not a section of its own.
    expect(outline.filter(({ level }) => level === 3)).toEqual([
      { level: 3, text: "Alpha skill" },
      { level: 3, text: "Beta skill" },
    ]);
  });

  it("never skips a level: each heading is at most one deeper than the one before", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [skill("alpha", "Alpha skill"), skill("beta", "Beta skill")],
      warnings: [],
    });

    const levels = headingLevels(await renderSkillsPage());

    expect(levels.length).toBeGreaterThan(3);
    expect(levels[0]).toBe(1);
    levels.slice(1).forEach((level, index) => {
      expect(level, `heading ${index + 1} in ${levels.join(",")}`).toBeLessThanOrEqual(
        (levels[index] ?? 0) + 1,
      );
    });
  });
});

describe("skill directory empty states", () => {
  it("says no skill is available in a paragraph, not in a heading", async () => {
    const html = await renderSkillsPage();

    expect(html).toContain("No skills available yet");
    expect(html).toMatch(/<p[^>]*>No skills available yet<\/p>/u);
    expect(headings(html).map(({ text }) => text)).not.toContain("No skills available yet");
  });

  it("says nothing matches in a paragraph, not in a heading", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [skill("alpha", "Alpha skill")],
      warnings: [],
    });

    const html = await renderSkillsPage("?q=zzzz");

    expect(html).toContain("No matching skills");
    expect(html).toMatch(/<p[^>]*>No matching skills<\/p>/u);
    expect(headings(html).map(({ text }) => text)).not.toContain("No matching skills");
  });
});

describe("scopes page heading outline", () => {
  it("keeps the explanatory sentence after the level-1 heading, inside the Scopes region", async () => {
    const html = await renderScopesPage();
    const titleIndex = html.indexOf(SCOPES_TITLE);
    const sentenceIndex = html.indexOf(SCOPES_SENTENCE);

    expect(titleIndex).toBeGreaterThan(-1);
    expect(sentenceIndex).toBeGreaterThan(-1);
    // The h1 names the region and comes before the sentence it explains.
    expect(titleIndex).toBeLessThan(sentenceIndex);
    expect(isInside(html, SCOPES_REGION, SCOPES_TITLE)).toBe(true);
    expect(isInside(html, SCOPES_REGION, SCOPES_SENTENCE)).toBe(true);
  });

  it("gives the page one level-1 heading and no level-2 heading above it", async () => {
    const html = await renderScopesPage();
    const levels = headingLevels(html);

    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
  });
});
