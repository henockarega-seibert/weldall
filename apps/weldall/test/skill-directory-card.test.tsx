import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SkillDirectory } from "../src/app/_components/skill-directory";
import type { VisibleSkill } from "../src/server/skills/service";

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

function renderDirectory(
  skills: VisibleSkill[],
  retrievalCounts: Record<string, number> = {},
  searchParams?: string,
) {
  return renderToStaticMarkup(
    createElement(
      NuqsTestingAdapter,
      searchParams ? { searchParams } : null,
      createElement(SkillDirectory, { retrievalCounts, skills }),
    ),
  );
}

/** The first skill card, so assertions ignore the filter controls above the list. */
function firstCard(html: string): string {
  const start = html.indexOf("<article");
  const end = html.indexOf("</article>");
  return start === -1 || end === -1 ? "" : html.slice(start, end);
}

const occurrences = (haystack: string, needle: string) => haystack.split(needle).length - 1;

/** The lock badge's count, read from the card the paragraph belongs to. */
function badgeCount(card: string): number {
  const match = card.match(/aria-label="Missing (\d+) scopes?"/u);
  return match?.[1] ? Number(match[1]) : 0;
}

/** The scopes the card's paragraph lists, in the order it lists them. */
function listedScopes(card: string): string[] {
  const match = card.match(/Missing scopes?: ([^.]+)\./u);
  return match?.[1] ? match[1].split(", ") : [];
}

/** The availability count the region names, and the counts it should match. */
function availability(html: string) {
  const match = html.match(
    /aria-label="Available skills: (\d+) of (\d+) available to you(?:, (\d+) locked)?"/u,
  );
  return match
    ? {
        available: Number(match[1]),
        total: Number(match[2]),
        locked: Number(match[3] ?? 0),
      }
    : null;
}

describe("skill directory card", () => {
  it("names the missing scopes on a locked card and who has to grant them", () => {
    const card = firstCard(
      renderDirectory([
        createSkill({
          slug: "expense-review",
          title: "Review expenses",
          available: false,
          requiredScopes: ["expenses:read", "expenses:approve"],
          missingScopes: ["expenses:approve", "expenses:write"],
        }),
      ]),
    );

    expect(card).toContain("Missing scopes: expenses:approve, expenses:write.");
    expect(card).toContain("An administrator must grant them.");
    expect(card).toContain('aria-label="Missing 2 scopes"');
  });

  it("uses the singular wording for a single missing scope", () => {
    const card = firstCard(
      renderDirectory([
        createSkill({ slug: "one", available: false, missingScopes: ["expenses:read"] }),
      ]),
    );

    expect(card).toContain("Missing scope: expenses:read.");
    expect(card).toContain("An administrator must grant it.");
    expect(card).toContain('aria-label="Missing 1 scope"');
  });

  it("states the lock and the missing scope count in a locked card's name", () => {
    const card = firstCard(
      renderDirectory([
        createSkill({
          slug: "expense-review",
          title: "Review expenses",
          available: false,
          missingScopes: ["expenses:approve", "expenses:write"],
        }),
      ]),
    );

    expect(card).toContain('aria-label="View Review expenses, locked, missing 2 scopes"');
  });

  it("keeps an available card's name to the action and the title", () => {
    const card = firstCard(
      renderDirectory([createSkill({ slug: "budget", title: "Analyze budget" })]),
    );

    expect(card).toContain('aria-label="View Analyze budget"');
    expect(card).not.toContain("locked");
  });

  it("says only that the card is locked when it lists no missing scope", () => {
    const card = firstCard(
      renderDirectory([createSkill({ slug: "quiet", available: false, missingScopes: [] })]),
    );

    expect(card).toContain('aria-label="View quiet, locked"');
    expect(card).toContain('aria-label="Locked"');
    expect(card).not.toContain("missing 0");
  });

  it("counts in the badge exactly the scopes the paragraph lists", () => {
    const card = firstCard(
      renderDirectory([
        createSkill({
          slug: "expense-review",
          available: false,
          missingScopes: ["expenses:read", "expenses:write", "expenses:approve"],
        }),
      ]),
    );

    expect(listedScopes(card)).toHaveLength(3);
    expect(badgeCount(card)).toBe(listedScopes(card).length);
  });

  it("does not repeat the title as the card's description", () => {
    const card = firstCard(
      renderDirectory([
        createSkill({ slug: "runbook", title: "Create a runbook", preview: "Create a runbook" }),
      ]),
    );

    expect(card).not.toContain('class="skill-card-preview"');
    // The title still reaches the reader as the link name and as the heading.
    expect(occurrences(card, "Create a runbook")).toBe(2);
  });

  it("keeps a description that says something the title does not", () => {
    const card = firstCard(
      renderDirectory([
        createSkill({
          slug: "runbook",
          title: "Create a runbook",
          preview: "Turn incidents into steps",
        }),
      ]),
    );

    expect(card).toContain('<p class="skill-card-preview">Turn incidents into steps</p>');
  });

  it("labels the flame with the count and window and keeps its accessible name", () => {
    const card = firstCard(renderDirectory([createSkill({ slug: "popular" })], { popular: 64 }));

    expect(card).toContain(">64 uses · 7 days<");
    expect(card).toContain('aria-label="64 users retrieved this skill in the last 7 days"');
  });

  it("renders tags that normalise to the same value once", () => {
    const card = firstCard(
      renderDirectory([
        createSkill({
          slug: "contract-review",
          title: "Review a contract",
          meta: { tags: ["Contract Review", "contract-review", "CONTRACT  REVIEW", "review"] },
        }),
      ]),
    );

    expect(occurrences(card, "<span>Contract Review</span>")).toBe(1);
    expect(card).not.toContain("CONTRACT  REVIEW");
    expect(card).toContain("<span>Review</span>");
  });

  it("names the region with a count its list matches", () => {
    const html = renderDirectory([
      createSkill({ slug: "a" }),
      createSkill({ slug: "b" }),
      createSkill({ slug: "c", available: false, missingScopes: ["x:read"] }),
      createSkill({ slug: "d", available: false, missingScopes: ["x:read"] }),
      createSkill({ slug: "e", available: false, missingScopes: ["x:read", "x:write"] }),
    ]);

    expect(availability(html)).toEqual({ available: 2, total: 5, locked: 3 });
    expect(occurrences(html, "<article")).toBe(5);
    expect(occurrences(html, "skill-card-locked")).toBe(3);
  });

  it("counts only the cards a filter leaves in the list", () => {
    const html = renderDirectory(
      [
        createSkill({ slug: "a", meta: { tags: ["budgeting"] } }),
        createSkill({
          slug: "b",
          available: false,
          missingScopes: ["x:read"],
          meta: { tags: ["budgeting"] },
        }),
        createSkill({ slug: "c" }),
      ],
      {},
      "?tag=budgeting",
    );

    expect(availability(html)).toEqual({ available: 1, total: 2, locked: 1 });
    expect(occurrences(html, "<article")).toBe(2);
    expect(occurrences(html, "skill-card-locked")).toBe(1);
  });

  it("never names the region as if everything it lists were available", () => {
    const html = renderDirectory([
      createSkill({ slug: "a", available: false, missingScopes: ["x:read"] }),
    ]);

    expect(html).not.toContain('aria-label="Available skills"');
    expect(availability(html)).toEqual({ available: 0, total: 1, locked: 1 });
  });

  it("filters by a tag spelled differently from the card label", () => {
    const html = renderDirectory(
      [
        createSkill({
          slug: "contract-review",
          title: "Review a contract",
          meta: { tags: ["Contract Review"] },
        }),
        createSkill({
          slug: "expense-review",
          title: "Review expenses",
          meta: { tags: ["expenses"] },
        }),
      ],
      {},
      "?tag=contract%20review",
    );

    expect(html).toContain("Review a contract");
    expect(html).not.toContain("Review expenses");
  });
});
