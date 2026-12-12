import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SkillCounts, VisibleSkill } from "../src/server/skills/service";

const mocks = vi.hoisted(() => ({
  listVisibleSkills: vi.fn(),
  requireAdminUser: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: vi.fn().mockResolvedValue(new Headers()) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../src/server/admin/service", () => ({
  isAdminEmail: vi.fn().mockResolvedValue(false),
  requireAdminUser: mocks.requireAdminUser,
}));
vi.mock("../src/server/auth/auth", () => ({
  auth: {
    api: {
      getSession: vi.fn().mockResolvedValue({ user: { id: "user-1", email: "user@example.com" } }),
    },
  },
}));
vi.mock("../src/server/branding", () => ({
  getEffectiveCliLogoUrls: vi.fn().mockResolvedValue({ light: "", dark: "" }),
}));
vi.mock("../src/server/skills/appearance-icons", () => ({
  resolveLucideIconNode: vi.fn().mockResolvedValue(null),
}));
vi.mock("../src/server/skills/brand-icons", () => ({ resolveBrandIcon: vi.fn(() => null) }));
vi.mock("../src/server/skills/catalogs", () => ({ refreshDueCatalogs: vi.fn() }));
vi.mock("../src/server/skills/retrieval-metrics", () => ({
  getSkillRetrievalCountsBySlugs: vi.fn().mockResolvedValue({}),
}));
vi.mock("../src/server/skills/service", () => ({ listVisibleSkills: mocks.listVisibleSkills }));
vi.mock("../src/server/agents/service", () => ({ agentsOffered: vi.fn().mockResolvedValue(true) }));
vi.mock("../src/server/apps/service", () => ({ appsOffered: vi.fn().mockResolvedValue(true) }));
vi.mock("../src/server/statistics/access", () => ({
  canViewStatistics: vi.fn().mockResolvedValue(false),
}));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children: React.ReactNode }) => <header>{children}</header>,
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));

import SkillsPage from "../src/app/skills/page";
import {
  SkillCard,
  SkillDirectory,
  SkillDirectoryRecent,
} from "../src/app/_components/skill-directory";
import type { SkillScopeMeanings } from "../src/app/_components/skill-directory";

function createSkill(overrides: Partial<VisibleSkill> & Pick<VisibleSkill, "slug">): VisibleSkill {
  return {
    title: overrides.slug,
    preview: "",
    requiredScopes: [],
    visibility: "DEFAULT",
    available: true,
    missingScopes: [],
    updatedAt: "2026-01-01T00:00:00.000Z",
    source: { type: "admin" },
    ...overrides,
  };
}

/** The directory on its own, with the nuqs context its client filters read. */
function renderDirectory(
  skills: VisibleSkill[],
  {
    canGrant = false,
    counts,
    scopeMeanings,
    searchParams,
  }: {
    canGrant?: boolean;
    counts?: SkillCounts;
    scopeMeanings?: SkillScopeMeanings;
    searchParams?: string;
  } = {},
) {
  return renderToStaticMarkup(
    createElement(
      NuqsTestingAdapter,
      searchParams ? { searchParams } : null,
      createElement(SkillDirectory, {
        canGrant,
        counts,
        retrievalCounts: {},
        scopeMeanings,
        skills,
      }),
    ),
  );
}

/** The band's rail on its own, so a query can be applied without the page around it. */
function renderRail(skills: VisibleSkill[], searchParams?: string) {
  return renderToStaticMarkup(
    createElement(
      NuqsTestingAdapter,
      searchParams ? { searchParams } : null,
      createElement(SkillDirectoryRecent, { skills }),
    ),
  );
}

const readableText = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const occurrences = (haystack: string, needle: string) => haystack.split(needle).length - 1;

/** Every live region's text, in document order. The page keeps exactly one. */
const statusTexts = (html: string) =>
  [...html.matchAll(/<p[^>]*role="status"[^>]*>([\s\S]*?)<\/p>/gu)].map((match) =>
    (match[1] ?? "").replace(/<[^>]+>/gu, "").trim(),
  );

/** The one link into scope assignments, with its href decoded. */
function grantLink(html: string): { href: string; label: string } {
  // The page's bulk link sits above the grid; the cards below it carry their own links.
  const grid = html.indexOf("skill-directory-list");
  const links = [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/gu)].filter(
    (match) =>
      (match[2] ?? "").includes("in scope assignments") && (grid < 0 || match.index < grid),
  );

  expect(links).toHaveLength(1);
  return {
    href: (links[0]?.[1] ?? "").replace(/&amp;/g, "&"),
    label: links[0]?.[2] ?? "",
  };
}

/** The skill links a rail renders, in the order it renders them. */
const railSlugs = (html: string) =>
  [...html.matchAll(/href="\/skill\/([^"]+)"/gu)].map((match) => match[1] ?? "");

const firstCard = (html: string): string => {
  const start = html.indexOf("<article");
  const end = html.indexOf("</article>");
  return start === -1 || end === -1 ? "" : html.slice(start, end);
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listVisibleSkills.mockResolvedValue({ items: [], warnings: [] });
  mocks.requireAdminUser.mockRejectedValue(new Error("Administrator access is required."));
});

describe("the grant control names its action", () => {
  // Fifteen keys: the number the capture printed into the link, and far too many to read.
  const manyScopes = Array.from({ length: 15 }, (_, index) => `expenses:step-${index}`);
  const lockedSkills = () => [
    createSkill({
      slug: "alpha",
      title: "Alpha",
      available: false,
      requiredScopes: manyScopes.slice(0, 8),
      missingScopes: manyScopes.slice(0, 8),
    }),
    createSkill({
      slug: "beta",
      title: "Beta",
      available: false,
      requiredScopes: manyScopes.slice(8),
      missingScopes: manyScopes.slice(8),
    }),
  ];

  it("prints plain words instead of the fifteen scope keys it acts on", () => {
    const { href, label } = grantLink(renderDirectory(lockedSkills(), { canGrant: true }));

    expect(label).toBe("Grant 15 missing scopes in scope assignments");
    // No scope key reaches the reader: the destination lists them.
    expect(label).not.toMatch(/:/u);
    // The keys still travel in the href, all fifteen of them, one per locked skill.
    expect(href).toBe(
      `/admin/assignments/new?${manyScopes.map((scope) => `scope=${scope}`).join("&")}`,
    );
  });

  it("takes the grant set from the whole locked list, not the page a filter leaves", () => {
    const filtered = renderDirectory(lockedSkills(), { canGrant: true, searchParams: "?q=alpha" });

    // The filter leaves one card, and the grant still covers what every locked skill needs.
    expect(statusTexts(filtered)).toEqual(["1 of 1 skills shown, 0 available, 1 locked"]);
    expect(occurrences(grantLink(filtered).href, "scope=")).toBe(15);
  });

  it("says the same thing the resources page says about the same action", () => {
    const html = renderDirectory(lockedSkills(), { canGrant: true });

    // The resources page's shape: a plain "Grant … in scope assignments" link, no key list.
    expect(grantLink(html).label.startsWith("Grant ")).toBe(true);
    expect(grantLink(html).href.startsWith("/admin/assignments/new?scope=")).toBe(true);
    // Nothing is offered for copying when the reader can grant the scopes themselves.
    expect(html).not.toContain("Copy request");
  });
});

describe("the status line, the pager and the use count", () => {
  it("counts the population the pager pages once a query narrows the list", () => {
    const skills = Array.from({ length: 30 }, (_, index) =>
      createSkill({ slug: `runbook-${index}`, title: `Runbook ${index}` }),
    );
    const html = renderDirectory(skills, { searchParams: "?q=runbook" });

    // The pager divides 30 matches; the sentence must not say 103 or 24.
    expect(statusTexts(html)).toEqual(["24 of 30 skills shown, 24 available, 0 locked"]);
    expect(html).toContain("1–24 of 30");
  });

  it("keeps the inventory denominator when nothing narrows the list", () => {
    const html = renderDirectory(
      [
        createSkill({ slug: "alpha", title: "Alpha" }),
        createSkill({ slug: "beta", title: "Beta" }),
        createSkill({ slug: "gamma", title: "Gamma" }),
      ],
      { counts: { total: 102, available: 100, locked: 2 } },
    );

    // One page, no query: the sentence still says what the deployment holds, as /admin/skills does.
    expect(statusTexts(html)).toEqual(["3 of 102 skills shown, 3 available, 0 locked"]);
    expect(html).not.toContain('aria-label="Skill pages"');
  });

  it("says what the use count measures", () => {
    const directory = renderDirectory([createSkill({ slug: "runbook", title: "Runbook" })]);

    expect(readableText(directory)).toContain(
      "The flame counts the people who retrieved a skill in the last 7 days.",
    );

    // The card's own label counts people, not calls, so the sentence above is what it means.
    const card = renderToStaticMarkup(
      createElement(SkillCard, {
        animationOrder: 0,
        email: "sam@example.com",
        isRequestOpen: false,
        isRequested: false,
        onToggleRequest: () => undefined,
        retrievalCount: 64,
        skill: createSkill({ slug: "runbook", title: "Runbook" }),
      }),
    );

    expect(card).toContain('aria-label="64 people retrieved this skill in the last 7 days"');
    // One figure, one noun: the visible line, the accessible name and the tooltip agree, and
    // the sentence appears exactly twice because the label is also the tooltip's text.
    expect(card).toContain(">64 people · 7 days<");
    expect(occurrences(card, "64 people retrieved this skill in the last 7 days")).toBe(2);
    expect(card).not.toContain("64 users");
    expect(card).not.toContain("64 uses");
  });

  it("keeps the withheld sentence true once a query has narrowed the total", () => {
    const skills = [
      createSkill({ slug: "alpha", title: "Alpha" }),
      createSkill({ slug: "beta", title: "Beta" }),
    ];
    const counts = { total: 3, available: 3, locked: 0 };
    const narrowed = readableText(renderDirectory(skills, { counts, searchParams: "?q=alpha" }));

    // The withheld skill is outside the query's total, so "the total above" would be a lie; the
    // narrowed sentence names the installation and its whole inventory instead.
    expect(narrowed).toContain(
      "1 skill is withheld from this directory because it needs a connector this account cannot reach. This Weldall installation publishes 3 in total.",
    );

    const unfiltered = readableText(renderDirectory(skills, { counts }));
    expect(unfiltered).toContain(
      "1 skill is withheld from this directory because it needs a connector this account cannot reach. The total above still counts it.",
    );
  });
});

describe("the recently updated rail follows the query", () => {
  const skills = () => [
    createSkill({ slug: "alpha", title: "Alpha", updatedAt: "2026-01-01T00:00:00.000Z" }),
    createSkill({ slug: "beta", title: "Beta", updatedAt: "2026-01-02T00:00:00.000Z" }),
    createSkill({ slug: "gamma", title: "Gamma", updatedAt: "2026-01-03T00:00:00.000Z" }),
  ];

  it("lists only the skills the query matches", () => {
    expect(railSlugs(renderRail(skills(), "?q=beta"))).toEqual(["beta"]);
  });

  it("renders no rail at all when the query matches nothing", () => {
    expect(renderRail(skills(), "?q=zzzz")).toBe("");
  });

  it("follows the availability filter as well", () => {
    const withLocked = [
      ...skills(),
      createSkill({
        slug: "locked",
        title: "Locked",
        available: false,
        missingScopes: ["expenses:read"],
        updatedAt: "2026-01-04T00:00:00.000Z",
      }),
    ];

    expect(railSlugs(renderRail(withLocked, "?availability=locked"))).toEqual(["locked"]);
  });

  it("carries the query into the page's band", async () => {
    mocks.listVisibleSkills.mockResolvedValue({ items: skills(), warnings: [] });

    const html = renderToStaticMarkup(
      createElement(NuqsTestingAdapter, { searchParams: "?q=beta" }, await SkillsPage()),
    );
    const band = html.slice(
      html.indexOf('class="skill-directory-intro"'),
      html.indexOf('class="skill-directory-layout"'),
    );

    expect(railSlugs(band)).toEqual(["beta"]);
  });
});

describe("each card prints its slug", () => {
  it("shows the identifier the CLI addresses the skill by", () => {
    const card = firstCard(
      renderDirectory([createSkill({ slug: "expense-review", title: "Review expenses" })]),
    );

    expect(card).toMatch(/<code[^>]*>\s*expense-review\s*<\/code>/u);
  });

  it("prints a slug on every card, not only the first", () => {
    const html = renderDirectory([
      createSkill({ slug: "alpha", title: "Alpha" }),
      createSkill({ slug: "beta", title: "Beta" }),
    ]);

    expect(html).toMatch(/<code[^>]*>\s*alpha\s*<\/code>/u);
    expect(html).toMatch(/<code[^>]*>\s*beta\s*<\/code>/u);
  });
});

describe("search reads the skill's own content", () => {
  const lockedSkill = () =>
    createSkill({
      slug: "expense-review",
      title: "Review expenses",
      preview: "Review an expense report.",
      available: false,
      requiredScopes: ["expenses:read"],
      missingScopes: ["contracts:read"],
    });

  it("does not match through the missing-scope line the card prints", () => {
    const html = renderDirectory([lockedSkill()], { searchParams: "?q=contract" });

    // The card would print "Missing scope: contracts:read."; that sentence is not the skill.
    expect(readableText(html)).toContain("No matching skills");
    expect(statusTexts(html)).toEqual(["0 of 1 skills shown, 0 available, 0 locked"]);
  });

  it("does not match through the scope explanation beside it", () => {
    const html = renderDirectory([lockedSkill()], {
      scopeMeanings: {
        "contracts:read": { allows: "Read the finance ledger.", resource: "Finance" },
      },
      searchParams: "?q=finance",
    });

    expect(readableText(html)).toContain("No matching skills");
  });

  it("still matches the skill's own content", () => {
    const html = renderDirectory([lockedSkill()], { searchParams: "?q=expense" });

    expect(readableText(html)).toContain("Review expenses");
    expect(readableText(html)).not.toContain("No matching skills");
  });
});
