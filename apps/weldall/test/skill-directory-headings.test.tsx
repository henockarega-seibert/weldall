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
  DIRECTORY_TITLE_ID: "directory-table-title",
  MAIN_CONTENT_ID: "main-content",
  DirectoryHeader: ({ children }: { children: ReactNode }) => <header>{children}</header>,
  DirectoryListHeader: ({
    children,
    qualifier,
    title,
  }: {
    children: ReactNode;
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

import ScopesPage from "../src/app/scopes/page";
import SkillsPage from "../src/app/skills/page";
import { SKILLS_TITLE_ID } from "../src/app/_components/skill-directory-orientation";

const skill = (
  slug: string,
  title: string,
  tags: string[] = [],
  available = true,
): VisibleSkill => ({
  slug,
  title,
  preview: `${title} preview`,
  requiredScopes: available ? [] : ["reports:read"],
  visibility: "DEFAULT",
  available,
  missingScopes: available ? [] : ["reports:read"],
  updatedAt: "2026-01-01T00:00:00.000Z",
  meta: { tags },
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

const SCOPES_SENTENCE = "The table lists the scopes you hold.";
const SCOPES_TITLE = '<h1 id="directory-table-title"';

/** The name a region takes from the heading its aria-labelledby points at. */
function regionName(html: string): string | null {
  const region = /<div[^>]*role="region"[^>]*>/u.exec(html)?.[0];
  const id = region ? /aria-labelledby="([^"]+)"/u.exec(region)?.[1] : undefined;
  if (!id) return null;
  const target = new RegExp(`<h([1-6]) id="${id}"[^>]*>([\\s\\S]*?)</h\\1>`, "u").exec(html);
  return target ? (target[2] ?? "").replace(/<[^>]+>/gu, "").trim() : null;
}

/** Every live region's text, in document order. */
const statusTexts = (html: string) =>
  [...html.matchAll(/<p[^>]*role="status"[^>]*>([\s\S]*?)<\/p>/gu)].map((match) =>
    (match[1] ?? "").replace(/<[^>]+>/gu, "").trim(),
  );

/** Each card article with the heading that names it, resolved through its own id. */
const cardNames = (html: string) =>
  [...html.matchAll(/<article aria-labelledby="([^"]+)"[^>]*>([\s\S]*?)<\/article>/gu)].map(
    (match) => ({
      id: match[1] ?? "",
      name:
        new RegExp(`<h3[^>]*id="${match[1]}"[^>]*>([\\s\\S]*?)</h3>`, "u")
          .exec(match[2] ?? "")?.[1]
          ?.replace(/<[^>]+>/gu, "")
          .trim() ?? null,
    }),
  );

/** The classes on one heading, so a test names the heading it means. */
const headingClass = (html: string, level: number, text: string) =>
  new RegExp(`<h${level} class="([^"]*)"[^>]*>${text}</h${level}>`, "u").exec(html)?.[1] ?? "";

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

describe("skill directory names", () => {
  it("names the band from the page heading, and keeps that name through a tag filter", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [skill("alpha", "Alpha skill", ["budgeting"]), skill("beta", "Beta skill")],
      warnings: [],
    });

    const unfiltered = await renderSkillsPage();
    const filtered = await renderSkillsPage("?tag=budgeting");

    // The region is called what the page is called, and the name is the h1's own text.
    expect(regionName(unfiltered)).toBe("Skills");
    expect(unfiltered).toContain(`id="${SKILLS_TITLE_ID}"`);
    expect(headings(unfiltered).filter(({ level }) => level === 1)).toEqual([
      { level: 1, text: "Skills" },
    ]);
    // A filter narrows the list; it does not rename the landmark.
    expect(statusTexts(filtered)).toContain("1 available");
    expect(regionName(filtered)).toBe(regionName(unfiltered));
  });

  it("prints both counts in live regions, never in a landmark's name", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [
        skill("alpha", "Alpha skill", ["budgeting"]),
        skill("beta", "Beta skill"),
        skill("closed", "Closed skill", [], false),
      ],
      warnings: [],
    });

    const html = await renderSkillsPage();

    // The inventory count and the list's own count, each in a region that announces a change.
    expect(statusTexts(html)).toEqual([
      "2 of 3 skills available to you, 1 locked",
      "2 available, 1 locked",
    ]);
    // The count moved out of the name, so no landmark is named by a number that moves.
    expect(regionName(html)).not.toMatch(/\d+ of \d+/u);
    expect(html).not.toContain('aria-label="Available skills:');
  });

  it("names every card article with the heading it carries", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [skill("alpha", "Alpha skill"), skill("beta", "Beta skill")],
      warnings: [],
    });

    const html = await renderSkillsPage();
    const cards = cardNames(html);

    expect(cards).toEqual([
      { id: "skill-alpha", name: "Alpha skill" },
      { id: "skill-beta", name: "Beta skill" },
    ]);
    // Every article has a name, and no two cards answer to the same one.
    expect(cards.every(({ name }) => Boolean(name))).toBe(true);
    expect(new Set(cards.map(({ name }) => name)).size).toBe(cards.length);
  });

  it("sets the section and card headings from the shipped heading scale", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [skill("alpha", "Alpha skill")],
      warnings: [],
    });

    const html = await renderSkillsPage();
    const section = headingClass(html, 2, "All skills");
    const recent = headingClass(html, 2, "Recently updated");
    const card = headingClass(html, 3, "Alpha skill");

    // Both sections sit at level 2 and the card at level 3, each from the theme's own classes.
    expect(section).toContain("astryx-heading level-2");
    expect(recent).toContain("astryx-heading level-2");
    expect(card).toContain("astryx-heading level-3");
    // No heading reinvents size, leading, tracking, weight or case next to the token.
    for (const value of [section, recent, card]) {
      expect(value).not.toMatch(/text-\[|leading-\[|tracking-\[|font-weight:|capitalize/u);
    }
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
  it("puts the explanatory sentence after the level-1 heading of its table", async () => {
    const html = await renderScopesPage();
    const titleIndex = html.indexOf(SCOPES_TITLE);
    const sentenceIndex = html.indexOf(SCOPES_SENTENCE);

    expect(titleIndex).toBeGreaterThan(-1);
    expect(sentenceIndex).toBeGreaterThan(-1);
    // The table heading names the region first; the sentence sits under it, before the table.
    expect(titleIndex).toBeLessThan(sentenceIndex);
    // The page-level region is gone; the table's own named region is the only one.
    expect(html).not.toContain('<section aria-label="Scopes"');
  });

  it("gives the page one level-1 heading and no level-2 heading above it", async () => {
    const html = await renderScopesPage();
    const levels = headingLevels(html);

    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
  });
});
