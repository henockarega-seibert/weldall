import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** The two seeded expense skills' sources, read so the check runs without a database. */
const reviewSkill = readFileSync(
  new URL("../../../apps/expenses/src/review-skill.ts", import.meta.url),
  "utf8",
);
const seededSkills = readFileSync(
  new URL("../../../packages/db/prisma/seed.dev-skills.ts", import.meta.url),
  "utf8",
);

describe("S30 the expense skills name distinct jobs on the index", () => {
  it("opens the expenses.review skill with its own job, not a generic list", () => {
    expect(reviewSkill).toContain("Review one submitted expense and prepare an approval decision");
    expect(reviewSkill).toContain('title: "Review expenses"');
  });

  it("keeps the demo finance skill on its own job: policy fit and unusual items", () => {
    expect(seededSkills).toContain('title: "Review employee expenses"');
    expect(seededSkills).toContain(
      "check expense submissions for completeness, policy fit, and unusual items",
    );
  });

  it("gives the two review skills different opening clauses", () => {
    expect(reviewSkill).toContain("Review one submitted expense");
    expect(seededSkills).not.toContain("Review one submitted expense");
    expect(seededSkills).toContain("check expense submissions for completeness");
    expect(reviewSkill).not.toContain("check expense submissions for completeness");
  });
});
