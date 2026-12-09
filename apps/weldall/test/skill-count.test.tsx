import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@weldall/db";
import { SkillDirectoryOrientation } from "../src/app/_components/skill-directory-orientation";
import { SkillsTable } from "../src/app/admin/skills/skills-table";
import { listSkills } from "../src/server/admin/service";
import { listVisibleSkillsForScopes, type SkillCounts } from "../src/server/skills/service";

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

async function registryTotal(): Promise<number> {
  return (await listSkills({ page: 1, pageSize: 1 })).total;
}

async function visibleCounts(): Promise<SkillCounts> {
  return (await listVisibleSkillsForScopes([])).counts;
}

/**
 * The accessible name a browser computes for the availability region: the text of the paragraph its
 * `aria-labelledby` points at, not a second string written beside the visible one.
 */
function regionAccessibleName(html: string): string | null {
  const labelledBy = /aria-labelledby="([^"]+)"/u.exec(html)?.[1];
  if (!labelledBy) return null;
  return new RegExp(`id="${labelledBy}"[^>]*>([^<]*)<`, "u").exec(html)?.[1] ?? null;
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
    // Both numbers grow by the same three rows, so the band and the admin table report one
    // inventory rather than one filtered list each.
    expect(after.registry - before.registry).toBe(after.counts.total - before.counts.total);
  });

  it("prints the inventory total in the band even when it lists fewer skills", () => {
    // No skills are passed, so a band that fell back to the list it holds would print 0 of 0.
    const html = renderToStaticMarkup(
      createElement(SkillDirectoryOrientation, { counts: after.counts, skills: [] }),
    );

    expect(after.counts.total).toBeGreaterThan(0);
    expect(html).toContain(
      `${after.counts.available} of ${after.counts.total} skills available to you, ${after.counts.locked} locked`,
    );
  });

  it("names the availability region with the same sentence it prints", () => {
    // The capture that opened this defect printed 25 of 102 in the text and 25 of 101 in the
    // accessible name of the same list. The region now takes its name from the paragraph that
    // prints the count, so the two strings are one string.
    const counts: SkillCounts = { total: 102, available: 25, locked: 77 };
    const html = renderToStaticMarkup(
      createElement(SkillDirectoryOrientation, { counts, skills: [] }),
    );
    const sentence = "25 of 102 skills available to you, 77 locked";

    expect(html).toContain(`<p id="skill-availability">${sentence}</p>`);
    expect(regionAccessibleName(html)).toBe(sentence);
    // One sentence in the band, so a second stale count cannot sit beside it again.
    expect(html.split("skills available to you").length - 1).toBe(1);
  });

  it("prints the same total in the admin table as the band", () => {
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
    const band = renderToStaticMarkup(
      createElement(SkillDirectoryOrientation, { counts: after.counts, skills: [] }),
    );

    expect(admin).toContain(`${after.counts.total} skills in total.`);
    expect(band).toContain(`${after.counts.total} skills`);
  });
});
