import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { VisibleSkill } from "../src/server/skills/service";

import { SkillDirectory } from "../src/app/_components/skill-directory";

/**
 * The cycle-13 regression: cycle-12 replaced the named grant list with one unnamed link carrying
 * all fifteen keys, so a reader met "Grant the missing scopes in scope assignments" and no key at
 * all. These tests pin the named shape, so the wording cannot drift back without failing here.
 */
const MANY_SCOPES = Array.from({ length: 15 }, (_, index) => `expenses:step-${index}`);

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

/** Two locked skills whose keys add up to the fifteen-key union the capture printed. */
function lockedSkills(): VisibleSkill[] {
  return [
    createSkill({
      slug: "alpha",
      title: "Alpha",
      available: false,
      requiredScopes: MANY_SCOPES.slice(0, 8),
      missingScopes: MANY_SCOPES.slice(0, 8),
    }),
    createSkill({
      slug: "beta",
      title: "Beta",
      available: false,
      requiredScopes: MANY_SCOPES.slice(8),
      missingScopes: MANY_SCOPES.slice(8),
    }),
  ];
}

function renderDirectory(skills: VisibleSkill[], canGrant = true): string {
  return renderToStaticMarkup(
    createElement(
      NuqsTestingAdapter,
      null,
      createElement(SkillDirectory, { canGrant, retrievalCounts: {}, skills }),
    ),
  );
}

/** What the reader can actually read, tags dropped the way a browser renders them. */
const readableText = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

type GrantLink = { href: string; label: string };

/** Every link that names the grant destination, with its href decoded. */
function grantLinks(html: string): GrantLink[] {
  return [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/gu)]
    .map((match) => ({
      href: (match[1] ?? "").replace(/&amp;/g, "&"),
      label: (match[2] ?? "").trim(),
    }))
    .filter((link) => link.label.includes("in scope assignments"));
}

/** The scope keys a link carries in its query, in the order the form will read them. */
const keysOf = (href: string) =>
  [...href.matchAll(/[?&]scope=([^&]+)/gu)].map((match) => decodeURIComponent(match[1] ?? ""));

describe("the grant action names the keys it grants", () => {
  it("names each locked card's own missing scopes in that card's grant link", () => {
    const links = grantLinks(renderDirectory(lockedSkills()));

    // One link for the union above the grid, then one per locked card.
    expect(links).toHaveLength(3);
    const cardLinks = links.filter((link) => keysOf(link.href).length < MANY_SCOPES.length);
    expect(cardLinks.map((link) => link.label)).toEqual([
      `Grant ${MANY_SCOPES.slice(0, 8).join(", ")} in scope assignments`,
      `Grant ${MANY_SCOPES.slice(8).join(", ")} in scope assignments`,
    ]);
    // Each card's link carries its own keys and no others.
    expect(cardLinks.map((link) => keysOf(link.href))).toEqual([
      MANY_SCOPES.slice(0, 8),
      MANY_SCOPES.slice(8),
    ]);
  });

  it("names the union's count and its destination in the page's bulk link", () => {
    const bulk = grantLinks(renderDirectory(lockedSkills())).find(
      (link) => keysOf(link.href).length === MANY_SCOPES.length,
    );

    expect(bulk, "the page prints no link carrying the fifteen-key union").toBeDefined();
    expect(bulk?.label).toBe("Grant 15 missing scopes in scope assignments");
    expect(keysOf(bulk?.href ?? "")).toEqual(MANY_SCOPES);
  });

  it("keeps every key readable on the card, so the fifteen-key union is never the only path", () => {
    const html = renderDirectory(lockedSkills());
    const text = readableText(html);

    // Readable, not only in an href: every key the grant would carry is on screen beside it.
    for (const key of MANY_SCOPES) {
      expect(text, `${key} is not readable before the grant`).toContain(key);
    }
    const cardLinks = grantLinks(html).filter(
      (link) => keysOf(link.href).length < MANY_SCOPES.length,
    );
    expect(
      cardLinks.length,
      "the only grant path on the page is the fifteen-key union",
    ).toBeGreaterThan(0);
  });

  it("no longer prints the cycle-12 wording", () => {
    const html = renderDirectory(lockedSkills());

    // The unnamed bulk link and the unnamed card link are the regression; neither may return.
    expect(readableText(html)).not.toContain("Grant the missing scopes in scope assignments");
    expect(grantLinks(html).map((link) => link.label)).not.toContain("Grant it");
    expect(html).not.toContain(">Grant it<");
  });
});
