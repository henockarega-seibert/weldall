import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The three catalogue sources for the expense skills, read so the check runs without a database.
 * `expenses.list` is published by the e2e fixture, `expenses.review` by the resource service, and
 * the demo skill by the development seed, so each card's copy is pinned where it is written.
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const listFixture = read("../../../apps/e2e/test/system.spec.ts");
const reviewSkill = read("../../../apps/expenses/src/review-skill.ts");
const seededSkills = read("../../../packages/db/prisma/seed.dev-skills.ts");

/** One clause per skill, each naming the job the other two do not do. */
const listJob = "Load expenses with `weldall request";
const reviewJob = "Review one submitted expense and prepare an approval decision";
const demoJob = "audit a batch of employee expense submissions for completeness and policy fit";

describe("S43 the three expense skills state their difference", () => {
  it("states the listing job on expenses.list", () => {
    expect(listFixture).toContain('fill("List expenses")');
    expect(listFixture).toContain(listJob);
  });

  it("states the single-decision job on expenses.review", () => {
    expect(reviewSkill).toContain('title: "Review expenses"');
    expect(reviewSkill).toContain(reviewJob);
  });

  it("states the batch-policy job on demo.finance.expense-review", () => {
    expect(seededSkills).toContain('title: "Review employee expenses"');
    expect(seededSkills).toContain(demoJob);
    // The seed renders every purpose as the card's opening sentence.
    expect(seededSkills).toContain("Use this skill to ${skill.purpose}.");
  });

  it("keeps each clause out of the other two sources", () => {
    expect(reviewSkill).not.toContain(listJob);
    expect(reviewSkill).not.toContain(demoJob);
    expect(seededSkills).not.toContain(listJob);
    expect(seededSkills).not.toContain(reviewJob);
    expect(listFixture).not.toContain(reviewJob);
    expect(listFixture).not.toContain(demoJob);
  });
});
