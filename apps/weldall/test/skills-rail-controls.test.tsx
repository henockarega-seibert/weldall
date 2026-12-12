import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SkillDirectory, SkillDirectoryRecent } from "../src/app/_components/skill-directory";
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

const renderRail = (skills: readonly VisibleSkill[], searchParams?: string): string =>
  renderToStaticMarkup(
    createElement(
      NuqsTestingAdapter,
      searchParams ? { searchParams } : null,
      createElement(SkillDirectoryRecent, { skills }),
    ),
  );

const renderDirectory = (skills: readonly VisibleSkill[], searchParams?: string): string =>
  renderToStaticMarkup(
    createElement(
      NuqsTestingAdapter,
      searchParams ? { searchParams } : null,
      createElement(SkillDirectory, { retrievalCounts: {}, skills }),
    ),
  );

/** Each rail item's own markup, so an assertion cannot pass on a neighbouring item's text. */
const railItems = (html: string): string[] =>
  html
    .split("<li>")
    .slice(1)
    .map((item) => item.slice(0, item.indexOf("</li>")));

const firstCard = (html: string): string => {
  const start = html.indexOf("<article");
  const end = html.indexOf("</article>");
  return start === -1 || end === -1 ? "" : html.slice(start, end);
};

/** Every button's rendered markup, in document order. */
const buttons = (html: string): string[] =>
  [...html.matchAll(/<button\b[\s\S]*?<\/button>/gu)].map((match) => match[0]);

describe("the Recently updated rail", () => {
  it("carries the identifier and the update date a card carries", () => {
    const html = renderRail([
      createSkill({
        slug: "demo.contract-management.contract-portfolio",
        title: "Report on the contract portfolio",
        updatedAt: "2026-01-02T09:00:00.000Z",
      }),
    ]);
    const item = railItems(html)[0] ?? "";

    expect(item).toContain("demo.contract-management.contract-portfolio");
    expect(item).toContain("Updated Jan 2, 2026");
    expect(item).toContain(">Report on the contract portfolio<");
  });

  it("names what recently means, so three bare titles are not the whole explanation", () => {
    const html = renderRail([createSkill({ slug: "alpha" })]);

    expect(html).toContain("The three skills updated most recently, newest first");
  });

  it("states the lock state of a locked item, not only of a filtered one", () => {
    const html = renderRail([
      createSkill({
        slug: "closed",
        available: false,
        requiredScopes: ["contracts:read"],
        missingScopes: ["contracts:read"],
      }),
    ]);
    const item = railItems(html)[0] ?? "";

    expect(item).toContain("Locked · missing 1 scope");
    expect(item).toContain("Updated Jan 1, 2026");
    // The lock state stays in the link's own name as well as on the line.
    expect(item).toContain('aria-label="closed, locked, missing 1 scope"');
  });

  it("keeps one link per item, so the rail is three tab stops and not six", () => {
    const html = renderRail([
      createSkill({ slug: "alpha" }),
      createSkill({ slug: "beta" }),
      createSkill({ slug: "gamma" }),
    ]);

    expect(railItems(html)).toHaveLength(3);
    expect(html.match(/<a\b/gu)).toHaveLength(3);
  });
});

describe("the locked-count control", () => {
  const skills = [
    createSkill({ slug: "alpha", title: "Alpha" }),
    createSkill({ slug: "beta", title: "Beta" }),
    createSkill({
      slug: "closed",
      title: "Closed",
      available: false,
      missingScopes: ["reports:read"],
    }),
  ];

  it("names the action it performs instead of only the number it counts", () => {
    const html = renderDirectory(skills);
    const locked = buttons(html).find((button) => button.includes(">1 locked<")) ?? "";

    expect(locked).toContain('aria-label="Show only locked skills (1)"');
    // The visible label keeps the number, which is the control's shortcut into the view.
    expect(locked).toContain(">1 locked<");
  });

  it("matches its sibling: both counts are buttons of the same kind", () => {
    const html = renderDirectory(skills);
    const markup = buttons(html);
    const locked = markup.find((button) => button.includes(">1 locked<")) ?? "";
    const available = markup.find((button) => button.includes(">2 available<")) ?? "";

    expect(locked).not.toBe("");
    expect(available).not.toBe("");
    expect(available).toContain('aria-label="Show only available skills (2)"');
    // Same element, same pressed semantics, so neither count reads as plain text beside a button.
    expect(available).toContain('aria-pressed="false"');
    expect(locked).toContain('aria-pressed="false"');
    expect(available.startsWith("<button")).toBe(true);
    expect(locked.startsWith("<button")).toBe(true);
  });

  it("marks the view each control opens as pressed, and only that one", () => {
    const lockedView = renderDirectory(skills, "?availability=locked");

    expect(lockedView).toContain('aria-pressed="true"');
    expect(lockedView.match(/aria-pressed="true"/gu)).toHaveLength(1);
    expect(lockedView).toContain('aria-label="Show only locked skills (1)"');
  });
});

describe("a filtered card", () => {
  const trainingPlan = () =>
    createSkill({
      slug: "demo.human-resources.training-plan",
      title: "Build a training plan",
      preview: "Turn a role's gaps into a plan.",
      available: false,
      requiredScopes: ["contracts:read", "people:manage"],
      missingScopes: ["contracts:read", "people:manage"],
    });

  it("states the scope key that matched, so a scope hit is not a mystery", () => {
    const card = firstCard(renderDirectory([trainingPlan()], "?q=contract"));

    expect(card).toContain("Matched the scope contracts:read.");
  });

  it("names the field a plain word matched", () => {
    // "build" reaches the title alone; "gaps" reaches the preview alone.
    expect(firstCard(renderDirectory([trainingPlan()], "?q=build"))).toContain(
      "Matched the title.",
    );
    expect(firstCard(renderDirectory([trainingPlan()], "?q=gaps"))).toContain(
      "Matched the description.",
    );
  });

  it("says nothing about matching when no search is running", () => {
    const html = renderDirectory([trainingPlan()]);

    expect(html).not.toContain("Matched ");
    expect(html).not.toContain('class="skill-card-match"');
  });

  it("marks every card it renders, so the sentence and the list hold the same set", () => {
    const html = renderDirectory(
      [trainingPlan(), createSkill({ slug: "alpha", title: "Alpha" })],
      "?q=contract",
    );

    // One card survives the filter, and it is the card that carries the reason.
    expect(html.split("<article").slice(1)).toHaveLength(1);
    expect(html.match(/class="skill-card-match"/gu)).toHaveLength(1);
  });

  it("leaves a card out when only one of two terms matches, and marks nothing", () => {
    const html = renderDirectory([trainingPlan()], "?q=contract+invoice");

    expect(html).toContain("No matching skills");
    expect(html).not.toContain('class="skill-card-match"');
  });
});

describe("the usage number", () => {
  it("says people, and states the count and window beside the flame", () => {
    const html = renderDirectory([createSkill({ slug: "popular" })]);
    const card = firstCard(html);

    expect(card).toContain(">0 people · 7 days<");
    expect(card).not.toContain("0 uses");
  });

  it("gives the flame a role, so its accessible name reaches the tree", () => {
    const html = renderDirectory([createSkill({ slug: "popular" })]);

    expect(html).toMatch(/<span[^>]*class="skill-retrieval-flame"[^>]*role="img"/u);
    // The same noun the visible line prints: one figure, one word (S21).
    expect(html).toContain('aria-label="0 people retrieved this skill in the last 7 days"');
    expect(html).toContain(">0 people · 7 days<");
  });
});
