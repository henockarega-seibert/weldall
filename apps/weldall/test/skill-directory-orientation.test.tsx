import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
vi.mock("../src/app/_components/skill-directory", () => ({
  SkillDirectory: () => <div data-testid="skill-directory" />,
}));
vi.mock("../src/app/_components/agent-directory", () => ({
  AgentDirectory: () => <div data-testid="agent-directory" />,
}));
vi.mock("../src/app/_components/app-directory", () => ({
  AppDirectory: () => <div data-testid="app-directory" />,
}));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children: React.ReactNode }) => <header>{children}</header>,
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));

import AgentsPage, { metadata as agentsMetadata } from "../src/app/agents/page";
import AppsPage, { metadata as appsMetadata } from "../src/app/apps/page";
import SkillsPage, { metadata as skillsMetadata } from "../src/app/skills/page";
import { SkillDirectoryOrientation } from "../src/app/_components/skill-directory-orientation";

const skill = (slug: string, updatedAt: string, available = true): VisibleSkill => ({
  slug,
  title: `Title ${slug}`,
  preview: `${slug} preview`,
  requiredScopes: available ? [] : ["reports:read"],
  visibility: "DEFAULT",
  available,
  missingScopes: available ? [] : ["reports:read"],
  updatedAt,
  source: { type: "admin" },
});

const renderBand = (skills: readonly VisibleSkill[]) =>
  renderToStaticMarkup(<SkillDirectoryOrientation skills={skills} />);

const renderSkillsPage = async () => renderToStaticMarkup(await SkillsPage());

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listVisibleSkills.mockResolvedValue({ items: [], warnings: [] });
  mocks.listVisibleAgents.mockResolvedValue({ items: [] });
  mocks.listVisibleApps.mockResolvedValue({ items: [] });
});

describe("skill directory orientation band", () => {
  it("renders above the directory with the count of skills available to the reader", async () => {
    mocks.listVisibleSkills.mockResolvedValue({
      items: [
        skill("alpha", "2026-01-01T00:00:00.000Z"),
        skill("beta", "2026-01-02T00:00:00.000Z"),
        skill("locked", "2026-01-03T00:00:00.000Z", false),
      ],
      warnings: [],
    });

    const html = await renderSkillsPage();

    expect(html).toContain(
      "This directory lists the agent skills this deployment publishes, with a lock on the ones your scopes do not unlock yet.",
    );
    expect(html).toContain("2 of 3 skills available to you");
    expect(html.indexOf("skill-directory-intro")).toBeLessThan(
      html.indexOf('data-testid="skill-directory"'),
    );
    expect(html.indexOf("skill-directory-intro")).toBeGreaterThan(-1);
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
    expect(html).not.toContain("Recently updated");
  });

  it("lists up to five available skills, newest first, each linking to its page", () => {
    const html = renderBand([
      skill("a", "2026-01-01T00:00:00.000Z"),
      skill("b", "2026-01-02T00:00:00.000Z"),
      skill("c", "2026-01-03T00:00:00.000Z"),
      skill("d", "2026-01-04T00:00:00.000Z"),
      skill("e", "2026-01-05T00:00:00.000Z"),
      skill("f", "2026-01-06T00:00:00.000Z"),
      skill("locked", "2026-01-07T00:00:00.000Z", false),
    ]);

    expect(html).toContain("Recently updated");
    const links = [...html.matchAll(/href="\/skill\/([^"]+)"/gu)].map((match) => match[1]);
    expect(links).toEqual(["f", "e", "d", "c", "b"]);
    expect(html).not.toContain('href="/skill/locked"');
    expect(html).not.toContain('href="/skill/a"');
  });

  it("hides the recently updated list when the reader has nothing to open", () => {
    const html = renderBand([skill("locked", "2026-01-07T00:00:00.000Z", false)]);

    expect(html).not.toContain("Recently updated");
    expect(html).not.toContain('href="/skill/');
  });
});

describe("directory page titles", () => {
  it("titles the skills, agents and apps pages", async () => {
    expect(skillsMetadata.title).toBe("Skills");
    expect(agentsMetadata.title).toBe("Agents");
    expect(appsMetadata.title).toBe("Apps");
  });

  it("keeps the agents and apps directories rendering", async () => {
    expect(renderToStaticMarkup(await AgentsPage())).toContain('data-testid="agent-directory"');
    expect(renderToStaticMarkup(await AppsPage())).toContain('data-testid="app-directory"');
  });
});
