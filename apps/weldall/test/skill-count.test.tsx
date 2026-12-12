import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@weldall/db";
import {
  DEVELOPMENT_USERS,
  developmentRetrievalPlan,
} from "../../../packages/db/prisma/seed.dev-users";
import { SkillDirectory } from "../src/app/_components/skill-directory";
import { SkillsTable } from "../src/app/admin/skills/skills-table";
import { listSkills } from "../src/server/admin/service";
import {
  listVisibleSkillsForScopes,
  type SkillCounts,
  type VisibleSkill,
} from "../src/server/skills/service";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.useQuery }));
vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      skills: {
        list: { queryOptions: () => ({ kind: "skills" }) },
        sources: { queryOptions: () => ({ kind: "sources" }) },
      },
    },
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: mocks.useQueryStates,
}));

const id = randomUUID().replaceAll("-", "");
const key = `skillcount-${id}`;
const actor = "skill-count-test";

// The three rows the count has to reconcile: a manual skill this viewer cannot open, a discovered
// skill they can, and a discovered skill whose connector they cannot reach (the one that used to
// vanish from the directory's denominator instead of counting as locked).
const manualSlug = `${key}.manual-locked`;
const scopeKey = `${key}:read`;
const openSlug = `${key}.discovered-open`;
const gatedSlug = `${key}.discovered-gated`;

const before = { registry: 0, counts: { total: 0, available: 0, locked: 0 } as SkillCounts };
const after = { registry: 0, counts: { total: 0, available: 0, locked: 0 } as SkillCounts };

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

/**
 * Renders the directory with the availability filter the URL asked for. The directory is the only
 * surface that prints a count now, so this is the whole page's count under test.
 */
function renderDirectory({
  availability = "all",
  counts,
  skills,
}: {
  availability?: string;
  counts?: SkillCounts;
  skills: VisibleSkill[];
}): string {
  mocks.useQueryStates.mockReturnValue([
    { availability, q: "", resource: "", sort: "usage", tag: "" },
    vi.fn(),
  ]);
  const props: Parameters<typeof SkillDirectory>[0] = { retrievalCounts: {}, skills };
  if (counts) props.counts = counts;
  return renderToStaticMarkup(createElement(SkillDirectory, props));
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

async function registryTotal(): Promise<number> {
  return (await listSkills({ page: 1, pageSize: 1 })).total;
}

async function visibleCounts(): Promise<SkillCounts> {
  return (await listVisibleSkillsForScopes([])).counts;
}

async function createFixtures() {
  // The skill registry only counts scopes it knows, so the lock has to name a scope that exists.
  await db.scope.create({
    data: {
      key: scopeKey,
      description: "Skill count test scope",
      createdBy: actor,
      updatedBy: actor,
    },
  });
  await db.skill.create({
    data: {
      slug: manualSlug,
      title: "Manual skill the viewer cannot open",
      content: "# Manual skill the viewer cannot open",
      requiredScopes: [scopeKey],
      visibility: "DEFAULT",
      createdBy: actor,
      updatedBy: actor,
    },
  });
  const resource = await db.downstreamResource.create({
    data: {
      key,
      name: "Skill count test",
      resourceIdentifier: `https://${key}.example/api`,
      authorizationServer: `https://${key}.example`,
      downstreamClientId: `client-${key}`,
      enabled: true,
      skillDiscoveryEnabled: true,
      createdBy: actor,
      updatedBy: actor,
    },
  });
  await db.discoveredSkillCatalog.create({
    data: {
      resourceId: resource.id,
      sourceResourceVersion: resource.version,
      schemaVersion: 1,
      lastSuccessfulRefreshAt: new Date(),
      staleAfter: new Date(Date.now() + 60 * 60 * 1000),
      skills: {
        create: [
          {
            localId: "discovered-open",
            canonicalId: openSlug,
            title: "Discovered skill the viewer can open",
            content: "# Discovered skill the viewer can open",
            requiredScopes: [],
            mcpDependencies: [],
            visibility: "DEFAULT",
          },
          {
            localId: "discovered-gated",
            canonicalId: gatedSlug,
            title: "Discovered skill behind an unreachable connector",
            content: "# Discovered skill behind an unreachable connector",
            requiredScopes: [],
            mcpDependencies: [
              {
                connectorKey: `${key}-unconfigured`,
                tools: ["search"],
                includeResources: false,
              },
            ],
            visibility: "DEFAULT",
          },
        ],
      },
    },
  });
}

beforeAll(async () => {
  before.registry = await registryTotal();
  before.counts = await visibleCounts();
  await createFixtures();
  after.registry = await registryTotal();
  after.counts = await visibleCounts();
});

afterAll(async () => {
  await db.skill.deleteMany({ where: { slug: manualSlug } });
  await db.downstreamResource.deleteMany({ where: { key } });
  await db.scope.deleteMany({ where: { key: scopeKey } });
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useQueryStates.mockReturnValue([{ q: "", source: "", page: 1, sort: [] }, vi.fn()]);
});

describe("one skill count", () => {
  it("counts a skill it cannot list as locked instead of dropping it from the total", () => {
    expect(after.counts.total - before.counts.total).toBe(3);
    expect(after.counts.available - before.counts.available).toBe(1);
    expect(after.counts.locked - before.counts.locked).toBe(2);
    expect(after.counts.available + after.counts.locked).toBe(after.counts.total);
  });

  it("reaches the same total as the admin registry that prints /admin/skills", () => {
    // Both numbers grow by the same three rows, so the directory and the admin table report one
    // inventory rather than one filtered list each.
    expect(after.registry - before.registry).toBe(after.counts.total - before.counts.total);
  });

  it("prints one count sentence, and its total comes from the inventory rather than the list", () => {
    // Two cards and a 102-skill inventory: a sentence read off the rendered list would say 2 of 2.
    const counts: SkillCounts = { total: 102, available: 25, locked: 77 };
    const html = renderDirectory({
      counts,
      skills: [createSkill({ slug: "alpha" }), createSkill({ slug: "beta", available: false })],
    });

    expect(statusSentences(html)).toEqual(["2 of 102 skills shown, 1 available, 1 locked"]);
  });

  it("prints the locked count in the header toggle from the same numbers as the sentence", () => {
    const counts: SkillCounts = { total: 102, available: 25, locked: 77 };
    const html = renderDirectory({
      counts,
      skills: [createSkill({ slug: "alpha" }), createSkill({ slug: "beta", available: false })],
    });

    expect(lockedToggle(html)).toEqual({ label: "1 locked", pressed: false });
    // The toggle sits in the results heading, beside the sort control, not in a second region.
    const actions = html.indexOf('class="directory-heading-actions"');
    const toggle = html.indexOf('aria-pressed="false"');
    expect(actions).toBeGreaterThan(-1);
    expect(toggle).toBeGreaterThan(actions);
    expect(toggle).toBeLessThan(html.indexOf("Sort skills"));
  });

  it("cannot print two disagreeing totals once the locked filter is on", () => {
    const counts: SkillCounts = { total: 102, available: 25, locked: 77 };
    const html = renderDirectory({
      availability: "locked",
      counts,
      skills: [createSkill({ slug: "alpha" }), createSkill({ slug: "beta", available: false })],
    });

    expect(statusSentences(html)).toEqual(["1 of 102 skills shown, 0 available, 1 locked"]);
    expect(lockedToggle(html)).toEqual({ label: "1 locked", pressed: true });
  });

  it("prints the same total in the admin table as the directory", () => {
    mocks.useQuery.mockImplementation((options: { kind: string }) =>
      options.kind === "sources"
        ? { data: [], isPending: false, error: null }
        : {
            data: { items: [], total: after.counts.total },
            isPending: false,
            error: null,
          },
    );

    const admin = renderToStaticMarkup(createElement(SkillsTable));
    const directory = renderDirectory({
      counts: after.counts,
      skills: [createSkill({ slug: "alpha" })],
    });

    expect(admin).toContain(`${after.counts.total} skills in total.`);
    expect(statusSentences(directory)).toEqual([
      `1 of ${after.counts.total} skills shown, 1 available, 0 locked`,
    ]);
  });
});

describe("the seeded usage count", () => {
  // The seed writes the flame's number for every skill it creates, and /admin/users prints the
  // account total beside it: a seeded count that outran the accounts would state a number the
  // account list contradicts.
  const plans = Array.from({ length: 200 }, (_, index) => developmentRetrievalPlan(index));
  const accountTotal = DEVELOPMENT_USERS.length;

  it("never credits more people than the seed's own accounts", () => {
    expect(Math.max(...plans.map((plan) => plan.retrieverCount))).toBeLessThanOrEqual(accountTotal);
    expect(Math.max(...plans.map((plan) => plan.recentCount))).toBeLessThanOrEqual(accountTotal);
  });

  it("never counts more people in the 7 day window than in the 90 day one", () => {
    expect(plans.filter((plan) => plan.recentCount > plan.retrieverCount)).toEqual([]);
  });

  it("still credits the hottest skill to every account, so the flame has something to count", () => {
    expect(Math.max(...plans.map((plan) => plan.recentCount))).toBe(accountTotal);
    expect(new Set(plans.map((plan) => plan.recentCount)).size).toBeGreaterThan(3);
  });
});
