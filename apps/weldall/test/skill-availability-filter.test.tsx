import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  SKILL_AVAILABILITY_OPTIONS,
  SkillDirectory,
} from "../src/app/_components/skill-directory";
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

// Two skills the reader can open, one they cannot, and one tag to combine the filters with.
const skills: VisibleSkill[] = [
  createSkill({ slug: "alpha", title: "Alpha" }),
  createSkill({ slug: "beta", title: "Beta", meta: { tags: ["budgeting"] } }),
  createSkill({
    slug: "closed",
    title: "Closed",
    available: false,
    requiredScopes: ["reports:read"],
    missingScopes: ["reports:read"],
  }),
];

function renderDirectory(searchParams?: string, list: VisibleSkill[] = skills): string {
  return renderToStaticMarkup(
    createElement(
      NuqsTestingAdapter,
      searchParams ? { searchParams } : null,
      createElement(SkillDirectory, { retrievalCounts: {}, skills: list }),
    ),
  );
}

/** The titles of the cards the list actually renders, in order. */
function cardTitles(html: string): string[] {
  return html
    .split("<article")
    .slice(1)
    .map((card) => /<h3[^>]*>([\s\S]*?)<\/h3>/u.exec(card)?.[1]?.trim() ?? "");
}

/** Every count-bearing live region on the page, in document order. */
function statusSentences(html: string): string[] {
  return [...html.matchAll(/<p[^>]*role="status"[^>]*>([\s\S]*?)<\/p>/gu)].map((match) =>
    (match[1] ?? "").replace(/<[^>]+>/gu, "").trim(),
  );
}

/** The header count that toggles the locked view, and whether it is pressed. */
function lockedToggle(html: string): { label: string; pressed: boolean } | null {
  const match = /<button[^>]*aria-pressed="(true|false)"[^>]*>([\s\S]*?)<\/button>/u.exec(html);
  if (!match) return null;
  return {
    label: (match[2] ?? "").replace(/<[^>]+>/gu, "").trim(),
    pressed: match[1] === "true",
  };
}

/** A Selector's visible value, which is the label of the option it has selected. */
const triggerLabel = (label: string) => `>${label}</span>`;

describe("skill availability filter", () => {
  it("offers All, Available and Locked as the choices beside the sort control", () => {
    expect(SKILL_AVAILABILITY_OPTIONS.map(({ label }) => label)).toEqual([
      "All",
      "Available",
      "Locked",
    ]);

    const html = renderDirectory();
    const actions = html.indexOf('class="directory-heading-actions"');
    const availability = html.indexOf(triggerLabel("All"));
    const sort = html.indexOf(triggerLabel("Most used"));

    expect(actions).toBeGreaterThan(-1);
    expect(availability).toBeGreaterThan(actions);
    // The availability picker comes first, so it reads as the filter over the sorted list.
    expect(availability).toBeLessThan(sort);
  });

  it("shows the value the URL carries in the picker itself", () => {
    expect(renderDirectory("?availability=locked")).toContain(triggerLabel("Locked"));
    expect(renderDirectory("?availability=available")).toContain(triggerLabel("Available"));
    expect(renderDirectory()).toContain(triggerLabel("All"));
  });

  it("lists every skill when no availability filter is set", () => {
    expect(cardTitles(renderDirectory())).toEqual(["Alpha", "Beta", "Closed"]);
  });

  it("keeps only the skills the reader can open", () => {
    const html = renderDirectory("?availability=available");

    expect(cardTitles(html)).toEqual(["Alpha", "Beta"]);
    expect(statusSentences(html)).toEqual(["2 of 3 skills shown, 2 available, 0 locked"]);
  });

  it("keeps only the locked skills and marks the header count as pressed", () => {
    const html = renderDirectory("?availability=locked");

    expect(cardTitles(html)).toEqual(["Closed"]);
    expect(statusSentences(html)).toEqual(["1 of 3 skills shown, 0 available, 1 locked"]);
    expect(lockedToggle(html)).toEqual({ label: "1 locked", pressed: true });
  });

  it("combines the availability filter with the search and tag filters", () => {
    const html = renderDirectory("?availability=available&tag=budgeting");

    expect(cardTitles(html)).toEqual(["Beta"]);
    // The denominator stays the inventory, so a narrowed list still says what it was narrowed from.
    expect(statusSentences(html)).toEqual(["1 of 3 skills shown, 1 available, 0 locked"]);
  });

  it("prints one count, and the header toggle reads the same numbers", () => {
    const html = renderDirectory();

    expect(statusSentences(html)).toEqual(["3 of 3 skills shown, 2 available, 1 locked"]);
    expect(lockedToggle(html)).toEqual({ label: "1 locked", pressed: false });
  });

  it("hides the header toggle when the reader can open every skill", () => {
    const html = renderDirectory(undefined, [
      createSkill({ slug: "alpha", title: "Alpha" }),
      createSkill({ slug: "beta", title: "Beta" }),
    ]);

    expect(statusSentences(html)).toEqual(["2 of 2 skills shown, 2 available, 0 locked"]);
    expect(lockedToggle(html)).toBeNull();
  });

  it("says nothing matches when the filter empties the list", () => {
    const html = renderDirectory("?availability=locked", [
      createSkill({ slug: "alpha", title: "Alpha" }),
    ]);

    expect(cardTitles(html)).toEqual([]);
    expect(html).toContain("No matching skills");
    expect(statusSentences(html)).toEqual(["0 of 1 skills shown, 0 available, 0 locked"]);
  });
});
