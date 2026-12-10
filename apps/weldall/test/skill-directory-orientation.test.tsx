import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VisibleAgent } from "../src/server/agents/service";
import type { VisibleApp } from "../src/server/apps/service";
import type { VisibleSkill } from "../src/server/skills/service";

const mocks = vi.hoisted(() => ({
  listVisibleApps: vi.fn(),
  listVisibleAgents: vi.fn(),
  listVisibleSkills: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: vi.fn().mockResolvedValue(new Headers()) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../src/server/admin/service", () => ({
  isAdminEmail: vi.fn().mockResolvedValue(false),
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
vi.mock("../src/server/skills/service", () => ({
  listVisibleSkills: mocks.listVisibleSkills,
}));
vi.mock("../src/server/agents/service", () => ({
  agentContent: vi.fn(() => null),
  agentsOffered: vi.fn().mockResolvedValue(true),
  listVisibleAgents: mocks.listVisibleAgents,
  sharedByLabel: vi.fn(() => null),
}));
vi.mock("../src/server/apps/service", () => ({
  appsOffered: vi.fn().mockResolvedValue(true),
  listVisibleApps: mocks.listVisibleApps,
  ownerLabel: vi.fn(() => null),
  reviewDueSoon: vi.fn(() => false),
}));
vi.mock("../src/server/statistics/access", () => ({
  canViewStatistics: vi.fn().mockResolvedValue(false),
}));
// The directories render the names they are given, so a page that stops passing its list through
// (for example by swapping in an empty state) fails the test instead of rendering a bare shell.
vi.mock("../src/app/_components/agent-directory", () => ({
  AgentDirectory: ({ agents }: { agents: Array<{ name: string }> }) => (
    <ul data-testid="agent-directory">
      {agents.map((agent) => (
        <li key={agent.name}>{agent.name}</li>
      ))}
    </ul>
  ),
}));
vi.mock("../src/app/_components/app-directory", () => ({
  AppDirectory: ({ apps }: { apps: Array<{ name: string }> }) => (
    <ul data-testid="app-directory">
      {apps.map((app) => (
        <li key={app.name}>{app.name}</li>
      ))}
    </ul>
  ),
}));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children: React.ReactNode }) => <header>{children}</header>,
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));

import AgentsPage, { metadata as agentsMetadata } from "../src/app/agents/page";
import AppsPage, { metadata as appsMetadata } from "../src/app/apps/page";
import SkillsPage, { metadata as skillsMetadata } from "../src/app/skills/page";
import {
  SKILLS_TITLE_ID,
  SkillDirectoryOrientation,
} from "../src/app/_components/skill-directory-orientation";

const DESCRIPTION =
  "This directory lists the agent skills this deployment publishes, with a lock on the ones your scopes do not unlock yet.";

const skill = (
  slug: string,
  updatedAt: string,
  available = true,
  missingScopes: string[] = ["reports:read"],
  tags: string[] = [],
): VisibleSkill => ({
  slug,
  title: `Title ${slug}`,
  preview: `${slug} preview`,
  requiredScopes: available ? [] : missingScopes,
  visibility: "DEFAULT",
  available,
  missingScopes: available ? [] : missingScopes,
  updatedAt,
  meta: { tags },
  source: { type: "admin" },
});

/** One agent as the agents page lists it. */
const agent = (name: string): VisibleAgent => ({
  id: `resource.${name}`,
  sourceId: name,
  name,
  description: `${name} description`,
  own: false,
  ownerName: "Someone Else",
  scopes: ["reports:read"],
  config: { format: "weldall-agent", version: 1, definition: {} },
  revision: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  expiresAt: "2027-01-01T00:00:00.000Z",
  expired: false,
  source: { type: "resource", key: "resource", name: "Resource" },
});

/** One app as the apps page lists it. */
const app = (name: string): VisibleApp => ({
  id: `resource.${name}`,
  sourceId: name,
  name,
  description: `${name} description`,
  own: false,
  hasOwner: true,
  ownerName: "Someone Else",
  scopes: ["reports:read"],
  repository: { name: "org/repo", url: "https://git.example.com/org/repo" },
  url: "https://app.example.com",
  revision: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  expiresAt: "2027-01-01T00:00:00.000Z",
  expired: false,
  expiringSoonDays: null,
  source: { type: "resource", key: "resource", name: "Resource" },
});

/** Both the band and the grid read the directory query from the URL. */
const withDirectoryQuery = (element: React.ReactElement, searchParams?: string) =>
  createElement(NuqsTestingAdapter, searchParams ? { searchParams } : null, element);

const renderBand = (skills: readonly VisibleSkill[]) =>
  renderToStaticMarkup(withDirectoryQuery(<SkillDirectoryOrientation skills={skills} />));

const renderSkillsPage = async (searchParams?: string) =>
  renderToStaticMarkup(withDirectoryQuery(await SkillsPage(), searchParams));

/** Every heading level in document order. */
const headingLevels = (html: string) =>
  [...html.matchAll(/<h([1-6])[\s>]/gu)].map((match) => Number(match[1]));

const recentLinks = (html: string) =>
  [...html.matchAll(/href="\/skill\/([^"]+)"/gu)].map((match) => match[1]);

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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listVisibleSkills.mockResolvedValue({ items: [], warnings: [] });
  mocks.listVisibleAgents.mockResolvedValue({ items: [] });
  mocks.listVisibleApps.mockResolvedValue({ items: [] });
});

describe("skill directory orientation band", () => {
  it("gives the page its only level-1 heading, with no level-2 heading before it", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [
        skill("alpha", "2026-01-01T00:00:00.000Z"),
        skill("beta", "2026-01-02T00:00:00.000Z"),
      ],
      warnings: [],
    });

    const html = await renderSkillsPage();
    const levels = headingLevels(html);
    const bandStart = html.indexOf('class="skill-directory-intro"');
    const titleIndex = html.indexOf(`<h1 id="${SKILLS_TITLE_ID}">Skills</h1>`);

    expect(titleIndex).toBeGreaterThan(bandStart);
    expect(titleIndex).toBeLessThan(html.indexOf("</section>", bandStart));
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    expect(levels.indexOf(1)).toBe(0);
    expect(levels.indexOf(2)).toBeGreaterThan(levels.indexOf(1));
  });

  it("renders the search box directly under the availability sentence and above the grid", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [
        skill("alpha", "2026-01-01T00:00:00.000Z"),
        skill("beta", "2026-01-02T00:00:00.000Z"),
      ],
      warnings: [],
    });

    const html = await renderSkillsPage();
    const sentenceEnd =
      html.indexOf("2 of 2 skills available to you") + "2 of 2 skills available to you".length;
    const searchIndex = html.indexOf("<input");
    const gridIndex = html.indexOf('class="skill-directory-list"');

    expect(sentenceEnd).toBeGreaterThan(-1);
    expect(searchIndex).toBeGreaterThan(sentenceEnd);
    expect(html.slice(searchIndex, searchIndex + 120)).toContain('placeholder="Search skills"');
    // Inside the band, and above the grid.
    expect(searchIndex).toBeLessThan(html.indexOf('class="skill-directory-layout"'));
    expect(gridIndex).toBeGreaterThan(searchIndex);
    // Nothing but closing tags may sit between the sentence and the search box.
    expect(html.slice(sentenceEnd, searchIndex)).not.toMatch(/<(p|h[1-6]|ul|a|section)\b/u);
  });

  it("keeps the directory description and the availability count", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [
        skill("alpha", "2026-01-01T00:00:00.000Z"),
        skill("beta", "2026-01-02T00:00:00.000Z"),
        skill("locked", "2026-01-03T00:00:00.000Z", false),
      ],
      warnings: [],
    });

    const html = await renderSkillsPage();

    expect(html).toContain(DESCRIPTION);
    expect(html).toContain("2 of 3 skills available to you");
    expect(html.indexOf("skill-directory-intro")).toBeLessThan(
      html.indexOf('class="skill-directory-list"'),
    );
  });

  it("ranks available skills first and shows no locked skill once three available ones exist", () => {
    const html = renderBand([
      skill("a", "2026-01-01T00:00:00.000Z"),
      skill("b", "2026-01-02T00:00:00.000Z"),
      skill("c", "2026-01-03T00:00:00.000Z"),
      skill("d", "2026-01-04T00:00:00.000Z", false),
      skill("e", "2026-01-05T00:00:00.000Z", false, ["reports:read", "reports:write"]),
      skill("f", "2026-01-06T00:00:00.000Z"),
    ]);

    expect(html).toContain("Recently updated");
    expect(recentLinks(html)).toEqual(["f", "c", "b"]);
    // d and e are newer than b, yet a locked skill never takes one of three available slots.
    expect(html).not.toContain(", locked");
  });

  it("leads with an available skill even when a locked skill is newer", () => {
    const html = renderBand([
      skill("open", "2026-01-01T00:00:00.000Z"),
      skill("closed", "2026-01-09T00:00:00.000Z", false),
    ]);

    expect(recentLinks(html)[0]).toBe("open");
    // The lock state is part of the link's accessible name, not a detached mark beside it.
    expect(html).toContain('aria-label="Title closed, locked, missing 1 scope"');
    expect(html).toContain('aria-label="Title open"');
  });

  it("fills the third slot with the newest locked skill when fewer than three are available", () => {
    const html = renderBand([
      skill("open-old", "2026-01-01T00:00:00.000Z"),
      skill("open-new", "2026-01-02T00:00:00.000Z"),
      skill("closed-old", "2026-01-03T00:00:00.000Z", false),
      skill("closed-new", "2026-01-04T00:00:00.000Z", false, ["reports:read", "reports:write"]),
    ]);

    expect(recentLinks(html)).toEqual(["open-new", "open-old", "closed-new"]);
    expect(html).toContain('aria-label="Title closed-new, locked, missing 2 scopes"');
  });

  it("still marks a locked skill when the reader can open nothing", () => {
    const html = renderBand([skill("closed", "2026-01-07T00:00:00.000Z", false)]);

    expect(html).toContain("0 of 1 skills available to you");
    expect(html).toContain("Recently updated");
    expect(recentLinks(html)).toEqual(["closed"]);
    expect(html).toContain("Locked · missing 1 scope");
    expect(html).toContain('aria-label="Title closed, locked, missing 1 scope"');
  });

  it("leaves the card list below the band listing every skill", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [
        skill("alpha", "2026-01-01T00:00:00.000Z"),
        skill("beta", "2026-01-02T00:00:00.000Z"),
        skill("gamma", "2026-01-03T00:00:00.000Z"),
        skill("closed", "2026-01-04T00:00:00.000Z", false, ["reports:read", "reports:write"]),
      ],
      warnings: [],
    });

    const html = await renderSkillsPage();
    const bandStart = html.indexOf('class="skill-directory-intro"');
    const band = html.slice(bandStart, html.indexOf('class="skill-directory-layout"'));

    expect(recentLinks(band)).toEqual(["gamma", "beta", "alpha"]);
    // The grid still lists the locked skill the band left out, with its own link label.
    expect(html).toContain('aria-label="View Title closed, locked, missing 2 scopes"');
    expect(html).toContain('aria-label="View Title alpha"');
  });

  it("says no skill is available and links the next action", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [skill("locked", "2026-01-03T00:00:00.000Z", false)],
      warnings: [],
    });

    const html = await renderSkillsPage();

    expect(html).toContain("0 of 1 skills available to you");
    expect(html).toContain("No skill is available to you yet");
    expect(html).toContain('href="/scopes"');
  });
});

describe("the skill directory's accessible names", () => {
  it("names the band from the page heading, and keeps that name through a tag filter", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [
        skill("alpha", "2026-01-01T00:00:00.000Z", true, [], ["budgeting"]),
        skill("beta", "2026-01-02T00:00:00.000Z"),
      ],
      warnings: [],
    });

    const unfiltered = await renderSkillsPage();
    const filtered = await renderSkillsPage("?tag=budgeting");

    // The landmark answers to the page's own heading, not to a count.
    expect(regionName(unfiltered)).toBe("Skills");
    expect(headingLevels(unfiltered).indexOf(1)).toBe(0);
    // The filter changes what the list holds; it does not rename the landmark.
    expect(statusTexts(filtered)).toContain("1 available");
    expect(regionName(filtered)).toBe(regionName(unfiltered));
  });

  it("prints the availability count in a live region, not in the landmark's name", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [
        skill("alpha", "2026-01-01T00:00:00.000Z"),
        skill("locked", "2026-01-03T00:00:00.000Z", false),
      ],
      warnings: [],
    });

    const html = await renderSkillsPage();

    // The same numbers a sighted reader sees, in the regions that announce a change.
    expect(statusTexts(html)).toEqual([
      "1 of 2 skills available to you, 1 locked",
      "1 available, 1 locked",
    ]);
    expect(html).toContain(`id="${SKILLS_TITLE_ID}">Skills</h1>`);
    // Nothing names a landmark with the number that moves.
    expect(regionName(html)).not.toMatch(/\d+ of \d+/u);
    expect(html).not.toContain('aria-labelledby="skill-availability"');
  });

  it("names every card article with the heading it carries", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [
        skill("alpha", "2026-01-01T00:00:00.000Z"),
        skill("closed", "2026-01-04T00:00:00.000Z", false, ["reports:read", "reports:write"]),
      ],
      warnings: [],
    });

    const html = await renderSkillsPage();
    const cards = cardNames(html);

    expect(cards).toEqual([
      { id: "skill-alpha", name: "Title alpha" },
      { id: "skill-closed", name: "Title closed" },
    ]);
    // A locked card is named too: the article's name is its title, not its lock state.
    expect(cards.every(({ name }) => Boolean(name))).toBe(true);
    expect(new Set(cards.map(({ name }) => name)).size).toBe(cards.length);
  });
});

describe("directory page titles", () => {
  it("titles the skills, agents and apps pages", async () => {
    expect(skillsMetadata.title).toBe("Skills");
    expect(agentsMetadata.title).toBe("Agents");
    expect(appsMetadata.title).toBe("All apps");
  });

  it("keeps the agents and apps directories rendering", async () => {
    // A non-empty list, so the page renders its directory rather than an empty state.
    mocks.listVisibleAgents.mockResolvedValue({ items: [agent("Shared agent")] });
    mocks.listVisibleApps.mockResolvedValue({ items: [app("Shared app")] });

    const agentsHtml = renderToStaticMarkup(await AgentsPage());
    const appsHtml = renderToStaticMarkup(await AppsPage());

    expect(agentsHtml).toContain('data-testid="agent-directory"');
    expect(agentsHtml).toContain("Shared agent");
    expect(appsHtml).toContain('data-testid="app-directory"');
    expect(appsHtml).toContain("Shared app");
  });
});
