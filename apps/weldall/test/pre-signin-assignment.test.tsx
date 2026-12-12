import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@weldall/db";

vi.mock("../src/app/admin/assignments/assignments-table", () => ({
  AssignmentsTable: () => <p>Scope assignments table</p>,
}));
vi.mock("../src/app/admin/users/users-table", () => ({ UsersTable: () => <p>Users table</p> }));

import AssignmentsPage from "../src/app/admin/assignments/page";
import UsersPage from "../src/app/admin/users/page";
import {
  createScope,
  getAssignmentByEmail,
  replaceAssignment,
  type AdminActor,
} from "../src/server/admin/service";
import { effectiveScopesFor } from "../src/server/policy/resources";

const runId = randomUUID().replaceAll("-", "");
/** Never signed in: no User row carries this address at any point in this file. */
const email = `pre-signin-${runId}@example.com`;
const scopeKey = `presignin-${runId}:read`;
const actor: AdminActor = {
  id: `pre-signin-actor-${runId}`,
  email: `pre-signin-actor-${runId}@example.com`,
  requestId: `pre-signin-${runId}`,
};
const sentence = "can be created before the person's first sign-in";

beforeAll(async () => {
  await createScope({ key: scopeKey, description: "Granted before the first sign-in" }, actor);
});

afterAll(async () => {
  await db.emailScopeAssignment.deleteMany({ where: { normalizedEmail: email } });
  await db.scope.deleteMany({ where: { key: scopeKey } });
  await db.auditEvent.deleteMany({ where: { actorId: actor.id } });
});

const readableText = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

describe("an assignment for an address that has never signed in", () => {
  it("exists and grants its scopes with no user row behind it", async () => {
    expect(await db.user.count({ where: { email } })).toBe(0);

    await replaceAssignment({ email, scopeKeys: [scopeKey], expectedVersion: null }, actor);

    expect(await db.user.count({ where: { email } })).toBe(0);
    expect((await getAssignmentByEmail(email))?.scopes).toEqual([scopeKey]);
    await expect(effectiveScopesFor(email)).resolves.toContain(scopeKey);
  });
});

describe("pages that state the pre-sign-in case", () => {
  it("states it on /admin/assignments", () => {
    const text = readableText(renderToStaticMarkup(<AssignmentsPage />));

    expect(text).toContain(
      "An assignment can be created before the person's first sign-in, so the scopes are already in place when they arrive.",
    );
    expect(text.split(sentence)).toHaveLength(2);
  });

  it("states it on /admin/users", () => {
    const text = readableText(renderToStaticMarkup(<UsersPage />));

    expect(text).toContain(
      "A scope assignment can be created before the person's first sign-in, so their access is ready when their account appears.",
    );
    expect(text.split(sentence)).toHaveLength(2);
  });
});
