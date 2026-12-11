import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  SKILL_DIRECTORY_PAGE_SIZE,
  SkillCard,
  SkillDirectory,
  type SkillScopeMeanings,
} from "../src/app/_components/skill-directory";
import type { SkillCounts, VisibleSkill } from "../src/server/skills/service";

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

function renderDirectory({
  canGrant = false,
  counts,
  scopeMeanings,
  searchParams,
  skills,
}: {
  canGrant?: boolean;
  counts?: SkillCounts;
  scopeMeanings?: SkillScopeMeanings;
  searchParams?: string;
  skills: VisibleSkill[];
}): string {
  const props: Parameters<typeof SkillDirectory>[0] = {
    canGrant,
    retrievalCounts: {},
    skills,
  };
  if (counts) props.counts = counts;
  if (scopeMeanings) props.scopeMeanings = scopeMeanings;
  return renderToStaticMarkup(
    createElement(
      NuqsTestingAdapter,
      searchParams ? { searchParams } : null,
      createElement(SkillDirectory, props),
    ),
  );
}

function renderCard({
  scopeMeanings,
  skill,
}: {
  scopeMeanings?: SkillScopeMeanings;
  skill: VisibleSkill;
}): string {
  return renderToStaticMarkup(
    <SkillCard
      animationOrder={0}
      email="sam@example.com"
      isRequestOpen={false}
      isRequested={false}
      onToggleRequest={() => undefined}
      retrievalCount={0}
      scopeMeanings={scopeMeanings}
      skill={skill}
    />,
  );
}

const occurrences = (haystack: string, needle: string) => haystack.split(needle).length - 1;

/** The live status count, and the numbers it prints. */
function availability(html: string): { shown: number; total: number; locked: number } | null {
  const match = html.match(
    /<p[^>]*role="status"[^>]*>(\d+) of (\d+) skills shown, (\d+) available, (\d+) locked<\/p>/u,
  );
  return match
    ? { shown: Number(match[1]), total: Number(match[2]), locked: Number(match[4]) }
    : null;
}

/** Text as a reader sees it: tags removed, whitespace collapsed. */
function readableText(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

const manySkills = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    createSkill({ slug: `skill-${index + 1}`, title: `Skill ${index + 1}` }),
  );

describe("the skills grid pages through the shared pager", () => {
  it("renders one page of cards and a pager for the rest", () => {
    const html = renderDirectory({ skills: manySkills(30) });

    expect(occurrences(html, "<article")).toBe(SKILL_DIRECTORY_PAGE_SIZE);
    expect(html).toContain('aria-label="Skill pages"');
  });

  it("prints a count sentence that matches the page it is above", () => {
    const first = availability(renderDirectory({ skills: manySkills(30) }));
    const second = availability(
      renderDirectory({ skills: manySkills(30), searchParams: "?page=2" }),
    );

    expect(first).toEqual({ shown: SKILL_DIRECTORY_PAGE_SIZE, total: 30, locked: 0 });
    expect(second).toEqual({ shown: 30 - SKILL_DIRECTORY_PAGE_SIZE, total: 30, locked: 0 });
  });

  it("holds only one page of cards in the DOM on a later page", () => {
    const html = renderDirectory({ skills: manySkills(30), searchParams: "?page=2" });

    expect(occurrences(html, "<article")).toBe(30 - SKILL_DIRECTORY_PAGE_SIZE);
    expect(html).toContain('aria-label="Skill pages"');
  });

  it("clamps a page the list no longer has instead of rendering an empty grid", () => {
    const html = renderDirectory({ skills: manySkills(30), searchParams: "?page=9" });

    expect(occurrences(html, "<article")).toBe(30 - SKILL_DIRECTORY_PAGE_SIZE);
    expect(availability(html)?.shown).toBe(30 - SKILL_DIRECTORY_PAGE_SIZE);
  });

  it("leaves the list without a pager when one page holds it", () => {
    const html = renderDirectory({ skills: manySkills(5) });

    expect(occurrences(html, "<article")).toBe(5);
    expect(html).not.toContain('aria-label="Skill pages"');
  });
});

describe("the grant is one action for the page", () => {
  const lockedPage = () => [
    createSkill({
      slug: "expense-review",
      available: false,
      missingScopes: ["expenses:read"],
    }),
    createSkill({
      slug: "expense-approve",
      available: false,
      missingScopes: ["expenses:approve"],
    }),
  ];

  it("renders the grant sentence and its link once, not once per locked card", () => {
    const html = renderDirectory({ canGrant: true, skills: lockedPage() });

    expect(
      occurrences(
        html,
        "You hold the administrator scope, so you can grant the missing scopes yourself.",
      ),
    ).toBe(1);
    expect(occurrences(html, ">Grant it<")).toBe(0);
    // The page carries one bulk link with every locked scope, and each card names its own keys.
    const grantHrefs = [...html.matchAll(/href="(\/admin\/assignments\/new\?[^"]+)"/gu)].map(
      (match) => (match[1] ?? "").replace(/&amp;/g, "&"),
    );
    expect(grantHrefs[0]).toBe(
      "/admin/assignments/new?scope=expenses:read&scope=expenses:approve",
    );
    expect(grantHrefs).toContain("/admin/assignments/new?scope=expenses:read");
    expect(grantHrefs).toContain("/admin/assignments/new?scope=expenses:approve");
    // A reader who can grant is never offered the request instead.
    expect(html).not.toContain("Copy request");
  });

  it("keeps the grant link beside the locked count it acts on", () => {
    const html = renderDirectory({ canGrant: true, skills: lockedPage() });

    const heading = html.indexOf('class="skill-directory-results-heading"');
    const grant = html.indexOf("You hold the administrator scope");

    expect(heading).toBeGreaterThan(-1);
    expect(grant).toBeGreaterThan(heading);
    // Above the grid it acts on, so the reader meets the one grant before the cards.
    expect(grant).toBeLessThan(html.indexOf('class="skill-directory-list"'));
  });

  it("offers the request instead when the reader cannot grant", () => {
    const html = renderDirectory({ skills: lockedPage() });

    expect(html).not.toContain("You hold the administrator scope");
    expect(html).not.toContain("Grant it");
    expect(occurrences(html, ">Copy request<")).toBe(2);
  });
});

describe("a card is one tab stop", () => {
  const lockedCard = () =>
    renderCard({
      skill: createSkill({
        slug: "quiet",
        title: "Quiet",
        available: false,
        missingScopes: ["expenses:read", "expenses:approve"],
      }),
    });

  it("leaves the lock badge and the usage flame out of the tab order", () => {
    const card = lockedCard();

    expect(card).not.toMatch(/tabindex="0"/iu);
    // Both tooltips still name themselves for a reader who reaches them with a pointer.
    expect(card).toContain('aria-label="Missing 2 scopes"');
    expect(card).toContain('aria-label="0 users retrieved this skill in the last 7 days"');
  });

  it("keeps the lock state in the card link's own name", () => {
    const card = lockedCard();

    expect(card).toContain('aria-label="View Quiet, locked, missing 2 scopes"');
    expect(occurrences(card, "<a ")).toBe(1);
  });
});

describe("the card's own markup", () => {
  it("puts the title inside the card link", () => {
    const card = renderCard({
      skill: createSkill({ slug: "runbook", title: "Create a runbook" }),
    });

    expect(card).toMatch(/<a [^>]*href="\/skill\/runbook"[^>]*><h3[^>]*>Create a runbook<\/h3>/u);
    expect(occurrences(card, "<a ")).toBe(1);
  });

  it("renders the tags as a list", () => {
    const card = renderCard({
      skill: createSkill({
        slug: "contract-review",
        meta: { tags: ["Contract Review", "review"] },
        source: { type: "resource", key: "contracts", name: "Contract Service" },
      }),
    });

    expect(card).toContain('<ul class="skill-card-tags">');
    expect(card).toContain("<li><span>Contract Review</span></li>");
    expect(card).toContain(
      '<li><span class="skill-card-resource-tag">Contract Service</span></li>',
    );
    expect(occurrences(card, "<li>")).toBe(3);
  });

  it("says what a missing scope allows and which resource it belongs to", () => {
    const card = renderCard({
      scopeMeanings: {
        "expenses:approve": { allows: "Approve expenses", resource: "Expense Service" },
      },
      skill: createSkill({
        slug: "expense-review",
        available: false,
        missingScopes: ["expenses:read", "expenses:approve"],
      }),
    });

    expect(card).toContain('<ul class="skill-card-scope-meanings');
    // Only the scope with a description is explained; the other key stays on the missing line.
    expect(occurrences(card, "<li>")).toBe(1);
    expect(readableText(card)).toContain("expenses:approve: Approve expenses. In Expense Service.");
    expect(readableText(card)).toContain("Missing scopes: expenses:read, expenses:approve.");
  });

  it("explains nothing when no scope description is known", () => {
    const card = renderCard({
      skill: createSkill({
        slug: "expense-review",
        available: false,
        missingScopes: ["expenses:read"],
      }),
    });

    expect(card).not.toContain("skill-card-scope-meanings");
  });
});

describe("a skill the reader cannot be shown", () => {
  it("says how many are withheld and why, for one", () => {
    const html = renderDirectory({
      counts: { total: 3, available: 1, locked: 1 },
      skills: manySkills(2),
    });

    expect(readableText(html)).toContain(
      "1 skill is withheld from this directory because it needs a connector this account cannot reach. The total above still counts it.",
    );
    expect(availability(html)?.total).toBe(3);
  });

  it("says it for several", () => {
    const html = renderDirectory({
      counts: { total: 4, available: 1, locked: 1 },
      skills: manySkills(2),
    });

    expect(readableText(html)).toContain(
      "2 skills are withheld from this directory because they need a connector this account cannot reach. The total above still counts them.",
    );
  });

  it("stays quiet when the inventory lists everything it counts", () => {
    const html = renderDirectory({
      counts: { total: 2, available: 2, locked: 0 },
      skills: manySkills(2),
    });

    expect(readableText(html)).not.toContain("withheld");
  });
});
