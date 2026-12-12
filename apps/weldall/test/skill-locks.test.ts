import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@weldall/db";
import { listDirectoryScopes } from "../src/server/directory/search";
import { effectiveScopesFor } from "../src/server/policy/resources";
import {
  getVisibleSkill,
  listVisibleSkills,
  listVisibleSkillsForScopes,
} from "../src/server/skills/service";

// The scope directory (/scopes) reads its held set from effectiveScopesFor, and the skill directory
// must read that same set: a lock card may only name a scope the session does not hold.
const key = `skill-locks-${randomBytes(6).toString("hex")}`;
const email = `${key}@example.com`;
const heldScope = `${key}:held`;
const missingScope = `${key}:missing`;
const halfSlug = `${key}.half`;
const wholeSlug = `${key}.whole`;
const openSlug = `${key}.open`;
const provenance = { createdBy: key, updatedBy: key };

async function createSkill(slug: string, requiredScopes: string[]) {
  await db.skill.create({
    data: {
      slug,
      title: slug,
      content: `# ${slug}`,
      visibility: "DEFAULT",
      requiredScopes,
      ...provenance,
    },
  });
}

async function card(slug: string) {
  return (await listVisibleSkills(email)).items.find((item) => item.slug === slug);
}

describe("skill lock state against the held-scope source", () => {
  beforeAll(async () => {
    const held = await db.scope.create({
      data: { key: heldScope, description: "Held by the session", ...provenance },
    });
    await db.scope.create({
      data: { key: missingScope, description: "Not held by the session", ...provenance },
    });
    await db.emailScopeAssignment.create({
      data: {
        normalizedEmail: email,
        ...provenance,
        grants: { create: { scopeId: held.id, createdBy: key } },
      },
    });
    await createSkill(halfSlug, [heldScope, missingScope]);
    await createSkill(wholeSlug, [heldScope]);
    await createSkill(openSlug, []);
  });

  afterAll(async () => {
    await db.skill.deleteMany({ where: { createdBy: key } });
    await db.emailScopeAssignment.deleteMany({ where: { normalizedEmail: email } });
    await db.scope.deleteMany({ where: { key: { in: [heldScope, missingScope] } } });
  });

  it("holds exactly the granted scope", async () => {
    await expect(effectiveScopesFor(email)).resolves.toEqual([heldScope]);
  });

  it("names only the scope the session does not hold on a half-held card", async () => {
    const locked = await card(halfSlug);
    expect(locked).toMatchObject({
      requiredScopes: [heldScope, missingScope],
      available: false,
      missingScopes: [missingScope],
    });
  });

  it("unlocks a card whose scopes the session holds", async () => {
    expect(await card(wholeSlug)).toMatchObject({ available: true, missingScopes: [] });
  });

  it("keeps a scope-free card open", async () => {
    expect(await card(openSlug)).toMatchObject({ available: true, missingScopes: [] });
  });

  it("renders the same lock state from the held set the scope directory passes", async () => {
    const held = await effectiveScopesFor(email);
    const fromDirectory = await listVisibleSkillsForScopes(held);
    const fromSession = await listVisibleSkills(email);
    const mine = (items: typeof fromSession.items) =>
      items.filter((item) => item.slug.startsWith(`${key}.`));
    expect(mine(fromDirectory.items)).toEqual(mine(fromSession.items));
  });

  it("names no card missing a scope the scope directory lists as held", async () => {
    const held = (await listDirectoryScopes(email)).map((scope) => scope.key);
    expect(held).toContain(heldScope);
    const cards = (await listVisibleSkills(email)).items;
    expect(cards.length).toBeGreaterThan(0);
    for (const item of cards) {
      expect(item.missingScopes.filter((scope) => held.includes(scope))).toEqual([]);
    }
  });

  it("keeps the skill page's own lock state in step with the card", async () => {
    expect(await getVisibleSkill(email, halfSlug)).toMatchObject({
      available: false,
      missingScopes: [missingScope],
    });
  });
});
