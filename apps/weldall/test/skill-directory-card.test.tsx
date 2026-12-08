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
