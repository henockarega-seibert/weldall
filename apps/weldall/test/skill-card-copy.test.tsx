import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatTagLabel } from "../src/app/_components/format-tag";
import { SkillDirectory } from "../src/app/_components/skill-directory";
import type { VisibleSkill } from "../src/server/skills/service";

/** The tail every seeded skill ends with, identical on every card. */
const EXPECTED_RESULT_TAIL =
  "Expected result Return a concise result, identify missing information, and list the next actions with clear owners.";

/** A preview the way the skill service flattens content: title, summary, then that tail. */
function previewFor(title: string, summary: string): string {
  return `${title} ${summary} ${EXPECTED_RESULT_TAIL}`;
}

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

function renderDirectory(skills: VisibleSkill[], searchParams?: string) {
  return renderDirectoryWithRetrievals(skills, {}, searchParams);
}

function renderDirectoryWithRetrievals(
  skills: VisibleSkill[],
  retrievalCounts: Record<string, number>,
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

/** The card's description, which is the only paragraph the card renders by class. */
function cardDescription(card: string): string {
  const match = card.match(/<p class="skill-card-preview">([^<]*)<\/p>/u);
  return match?.[1] ?? "";
}

describe("skill card description", () => {
  it("drops the identical 'Expected result' tail every card carries", () => {
    const card = firstCard(
      renderDirectory([
        createSkill({
          slug: "runbook",
          title: "Create a runbook",
          preview: previewFor("Create a runbook", "Use this skill to turn incidents into steps."),
        }),
      ]),
    );

    expect(cardDescription(card)).toBe("Use this skill to turn incidents into steps.");
    expect(card).not.toContain("Expected result");
    expect(card).not.toContain("Return a concise result");
  });

  it("removes that tail from every card, not only the first", () => {
    const html = renderDirectory([
      createSkill({ slug: "a", title: "Alpha", preview: previewFor("Alpha", "First summary.") }),
      createSkill({ slug: "b", title: "Beta", preview: previewFor("Beta", "Second summary.") }),
    ]);

    expect(occurrences(html, "Expected result")).toBe(0);
    expect(html).toContain('<p class="skill-card-preview">First summary.</p>');
    expect(html).toContain('<p class="skill-card-preview">Second summary.</p>');
  });

  it("does not echo the title the card already shows as its heading", () => {
    const card = firstCard(
      renderDirectory([
        createSkill({
          slug: "runbook",
          title: "Create a runbook",
          preview: previewFor("Create a runbook", "Use this skill to turn incidents into steps."),
        }),
      ]),
    );

    expect(cardDescription(card)).not.toContain("Create a runbook");
    // The title still reaches the reader, as the link name and as the heading, and only there.
    expect(occurrences(card, "Create a runbook")).toBe(2);
  });

  it("renders no description when the preview only repeats the title", () => {
    const card = firstCard(
      renderDirectory([
        createSkill({
          slug: "runbook",
          title: "Create a runbook",
          preview: "Create a runbook",
        }),
      ]),
    );

    expect(card).not.toContain('class="skill-card-preview"');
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

    expect(cardDescription(card)).toBe("Turn incidents into steps");
  });
});

describe("the flame's words", () => {
  it("names the same people in the visible label and the accessible name", () => {
    const card = firstCard(
      renderDirectoryWithRetrievals([createSkill({ slug: "popular" })], { popular: 55 }),
    );

    // The visible label and the accessible name are read out of one sentence's words, so a reader
    // who hears the card is told the same thing as a reader who sees it.
    expect(card).toContain(">55 people · 7 days<");
    expect(card).toContain('aria-label="55 people retrieved this skill in the last 7 days"');
    expect(card).not.toContain("users retrieved");
  });

  it("keeps the noun singular for one person in both", () => {
    const card = firstCard(
      renderDirectoryWithRetrievals([createSkill({ slug: "quiet" })], { quiet: 1 }),
    );

    expect(card).toContain(">1 person · 7 days<");
    expect(card).toContain('aria-label="1 person retrieved this skill in the last 7 days"');
  });
});

describe("tag labels", () => {
  it("gives one label per slug, whatever spelling reached it", () => {
    const labels = [
      "contract review",
      "Contract Review",
      "CONTRACT  REVIEW",
      "contract-review",
    ].map(formatTagLabel);

    expect(new Set(labels)).toEqual(new Set(["Contract Review"]));
  });

  it("keeps an allowlisted acronym in upper case", () => {
    expect(formatTagLabel("nda")).toBe("NDA");
    expect(formatTagLabel("rfp")).toBe("RFP");
    expect(formatTagLabel("seo")).toBe("SEO");
  });

  it("capitalises a word that is not an allowlisted acronym", () => {
    expect(formatTagLabel("review")).toBe("Review");
    expect(formatTagLabel("accounts payable")).toBe("Accounts Payable");
    expect(formatTagLabel("")).toBe("");
  });

  it("labels the same tag identically on the card and in the filter heading", () => {
    const html = renderDirectory(
      [
        createSkill({
          slug: "nda-intake",
          title: "Process an NDA",
          meta: { tags: ["nda", "NDA", "nda-intake"] },
        }),
      ],
      "?tag=nda",
    );

    // One canonical label per slug: the card's spans and the heading both read "NDA".
    expect(html).toContain("<span>NDA</span>");
    expect(html).toContain("<span>NDA Intake</span>");
    expect(html).toContain('<h2 class="astryx-heading level-2 m-0">NDA</h2>');
    expect(occurrences(html, "<span>NDA</span>")).toBe(1);
    expect(html).not.toContain(">Nda<");
  });
});
