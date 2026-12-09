import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@weldall/db";
import { ADMIN_SCOPE_KEY, requireAdminUser } from "@/server/admin/service";
import { listDirectoryScopes } from "@/server/directory/search";
import { listVisibleSkills } from "@/server/skills/service";
import {
  AccessDeniedNotice,
  ADMIN_DENIAL,
  denialScopeFor,
  type RequestableScope,
} from "../src/app/access-denied/page";

// The page reads its session through these two; the truth under test is scope resolution.
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: async () => null } } }));

const run = randomUUID().replaceAll("-", "");
const heldScope = `accesstruth-${run}:held`;
const lockedScope = `accesstruth-${run}:locked`;
const skillSlug = `accesstruth-${run}-skill`;
const holderEmail = `accesstruth-${run}-holder@example.com`;
const deniedEmail = `accesstruth-${run}-denied@example.com`;
const holderId = `accesstruth-${run}-holder`;
const deniedId = `accesstruth-${run}-denied`;
const creator = `accesstruth-${run}`;

function required(value: RequestableScope | null): RequestableScope {
  if (value === null) throw new Error("expected the guard to deny this session");
  return value;
}

async function heldScopes(email: string): Promise<Set<string>> {
  return new Set((await listDirectoryScopes(email)).map(({ key }) => key));
}

async function missingScopesFor(email: string): Promise<string[]> {
  const skill = (await listVisibleSkills(email)).items.find(({ slug }) => slug === skillSlug);
  if (!skill) throw new Error("the fixture skill is not visible to this session");
  return skill.missingScopes;
}

async function grant(email: string, scopeKeys: string[]) {
  await db.emailScopeAssignment.create({
    data: {
      normalizedEmail: email,
      createdBy: creator,
      updatedBy: creator,
      grants: {
        create: scopeKeys.map((key) => ({
          createdBy: creator,
          scope: { connect: { key } },
        })),
      },
    },
  });
}

beforeAll(async () => {
  // `weldall:administer` is a protected system scope, so the guard only counts it as system.
  await db.scope.upsert({
    where: { key: ADMIN_SCOPE_KEY },
    create: {
      key: ADMIN_SCOPE_KEY,
      description: "Administer Weldall scopes and assignments.",
      isSystem: true,
      createdBy: creator,
      updatedBy: creator,
    },
    update: { isSystem: true },
  });
  await db.scope.createMany({
    data: [heldScope, lockedScope].map((key) => ({
      key,
      description: `Access truth fixture ${key}.`,
      createdBy: creator,
      updatedBy: creator,
    })),
  });
  await db.user.createMany({
    data: [
      { id: holderId, name: "Holder", email: holderEmail, emailVerified: true },
      { id: deniedId, name: "Denied", email: deniedEmail, emailVerified: true },
    ],
  });
  // One session holds the scope the denial page names; the other only holds the skill's first scope.
  await grant(holderEmail, [heldScope, ADMIN_SCOPE_KEY]);
  await grant(deniedEmail, [heldScope]);
  await db.skill.create({
    data: {
      slug: skillSlug,
      title: "Access truth fixture skill",
      content: "# Access truth fixture skill",
      requiredScopes: [heldScope, lockedScope],
      createdBy: creator,
      updatedBy: creator,
    },
  });
});

afterAll(async () => {
  await db.skill.deleteMany({ where: { slug: skillSlug } });
  await db.emailScopeAssignment.deleteMany({
    where: { normalizedEmail: { in: [holderEmail, deniedEmail] } },
  });
  await db.user.deleteMany({ where: { id: { in: [holderId, deniedId] } } });
  await db.scope.deleteMany({ where: { key: { in: [heldScope, lockedScope] } } });
});

describe("access truth", () => {
  it("agrees for one denied session across the held set, the skill lock set and the denial text", async () => {
    const held = await heldScopes(deniedEmail);
    expect([...held]).toEqual([heldScope]);
    expect(held.has(ADMIN_SCOPE_KEY)).toBe(false);
    expect(held.has(lockedScope)).toBe(false);

    const missing = await missingScopesFor(deniedEmail);
    expect(missing).toEqual([lockedScope]);
    // A lock never names a scope the session holds.
    expect(missing.filter((scope) => held.has(scope))).toEqual([]);

    const denial = required(await denialScopeFor({ id: deniedId }));
    expect(denial).toBe(ADMIN_DENIAL.scopeKey);
    expect(denial).toBe(ADMIN_SCOPE_KEY);

    const text = renderToStaticMarkup(
      <AccessDeniedNotice email={deniedEmail} freshInstall={false} scopeKey={denial} />,
    );
    expect(text).toContain(ADMIN_SCOPE_KEY);
    // The denial never claims a scope the session holds.
    expect([...held].filter((scope) => text.includes(scope))).toEqual([]);
    expect(text).not.toContain(heldScope);
  });

  it("prints no denial for a session that holds the scope the guard requires", async () => {
    const held = await heldScopes(holderEmail);
    expect(held.has(ADMIN_SCOPE_KEY)).toBe(true);
    expect(held.has(lockedScope)).toBe(false);

    // Holding the administrator scope does not unlock the skill: the lock still names only what is missing.
    const missing = await missingScopesFor(holderEmail);
    expect(missing).toEqual([lockedScope]);
    expect(missing.filter((scope) => held.has(scope))).toEqual([]);

    // The page asks the guard the admin layout asks, and it admits this session, so the page redirects.
    expect(ADMIN_DENIAL.guard).toBe(requireAdminUser);
    await expect(requireAdminUser(holderId)).resolves.toMatchObject({ email: holderEmail });
    expect(await denialScopeFor({ id: holderId })).toBeNull();
  });
});
