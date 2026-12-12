import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ADMIN_SCOPE_KEY, LOGIN_SCOPE_KEY, db, ensureSystemScopes } from "@weldall/db";
import { FIXTURE_ACCOUNTS, seedFixtureAccounts } from "../src/scripts/seed-login-fixture";

/** Reserved documentation domain: an account under it is fixture data, marked as test on the admin pages. */
const TEST_EMAIL_DOMAIN = "example.com";
const adminAccount = FIXTURE_ACCOUNTS.find((account) =>
  account.scopeKeys.includes(ADMIN_SCOPE_KEY),
)!;
const nonAdminAccount = FIXTURE_ACCOUNTS.find(
  (account) => !account.scopeKeys.includes(ADMIN_SCOPE_KEY),
)!;

/** A full row snapshot: `toEqual` then proves a seed run left the account byte for byte unchanged. */
const readAccount = async (email: string) => ({
  user: await db.user.findUnique({ where: { email } }),
  assignment: await db.emailScopeAssignment.findUnique({
    where: { normalizedEmail: email },
    include: { grants: { include: { scope: { select: { key: true } } } } },
  }),
});

const scopeKeysFor = async (email: string) => {
  const { assignment } = await readAccount(email);
  return (assignment?.grants ?? []).map((grant) => grant.scope.key).sort();
};

/** Writes the administrator rows exactly as `commitInstallation` does, unless they are already there. */
async function ensureAdministrator() {
  const email = adminAccount.email;
  const user =
    (await db.user.findUnique({ where: { email } })) ??
    (await db.user.create({
      data: { id: randomUUID(), email, name: adminAccount.name, emailVerified: true },
    }));
  const assignment =
    (await db.emailScopeAssignment.findUnique({ where: { normalizedEmail: email } })) ??
    (await db.emailScopeAssignment.create({
      data: { normalizedEmail: email, createdBy: user.id, updatedBy: user.id },
    }));
  const scopes = await db.scope.findMany({
    where: { key: { in: [ADMIN_SCOPE_KEY, LOGIN_SCOPE_KEY] } },
    select: { id: true },
  });
  for (const scope of scopes)
    await db.emailScopeGrant.upsert({
      where: { assignmentId_scopeId: { assignmentId: assignment.id, scopeId: scope.id } },
      create: { assignmentId: assignment.id, scopeId: scope.id, createdBy: user.id },
      update: {},
    });
  return readAccount(email);
}

let administratorCreated = false;
let administratorBefore: Awaited<ReturnType<typeof readAccount>>;

beforeAll(async () => {
  await db.$transaction((tx) => ensureSystemScopes(tx, "fixture-accounts-test"));
  administratorCreated =
    (await db.user.findUnique({ where: { email: adminAccount.email } })) === null;
  administratorBefore = await ensureAdministrator();
  await seedFixtureAccounts();
});

afterAll(async () => {
  // Restore the database to what it held before the run: the non-admin account, and the administrator
  // only when this test created it.
  const emails = [nonAdminAccount.email, ...(administratorCreated ? [adminAccount.email] : [])];
  await db.emailScopeAssignment.deleteMany({ where: { normalizedEmail: { in: emails } } });
  await db.user.deleteMany({ where: { email: { in: emails } } });
});

describe("login fixture accounts", () => {
  it("seeds a non-admin account that holds the login scope only", async () => {
    const { user } = await readAccount(nonAdminAccount.email);
    expect(user).not.toBeNull();
    expect(user?.name).toBe(nonAdminAccount.name);
    expect(user?.emailVerified).toBe(true);
    expect(await scopeKeysFor(nonAdminAccount.email)).toEqual([LOGIN_SCOPE_KEY]);
  });

  it("marks both fixture accounts as test data", () => {
    expect(FIXTURE_ACCOUNTS.map((account) => account.email)).toEqual([
      "alice@example.com",
      "carol@example.com",
    ]);
    for (const account of FIXTURE_ACCOUNTS)
      expect(account.email.endsWith(`@${TEST_EMAIL_DOMAIN}`)).toBe(true);
  });

  it("leaves the installed administrator account unchanged", async () => {
    expect(await readAccount(adminAccount.email)).toEqual(administratorBefore);
    expect(await scopeKeysFor(adminAccount.email)).toEqual(
      [ADMIN_SCOPE_KEY, LOGIN_SCOPE_KEY].sort(),
    );
  });

  it("declares both accounts and the scope set each one holds", async () => {
    for (const account of FIXTURE_ACCOUNTS)
      expect(await scopeKeysFor(account.email)).toEqual([...account.scopeKeys].sort());
  });

  it("adds nothing when the fixture runs again", async () => {
    await seedFixtureAccounts();
    const { user, assignment } = await readAccount(nonAdminAccount.email);
    expect(user).not.toBeNull();
    expect(await db.user.count({ where: { email: nonAdminAccount.email } })).toBe(1);
    expect(await db.emailScopeGrant.count({ where: { assignmentId: assignment?.id ?? "" } })).toBe(
      1,
    );
    expect(await readAccount(adminAccount.email)).toEqual(administratorBefore);
  });
});
