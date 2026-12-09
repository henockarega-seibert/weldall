import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { ADMIN_SCOPE_KEY, LOGIN_SCOPE_KEY, db } from "@weldall/db";
import {
  completeVerifiedAttempt,
  firstProviderId,
  installationCompleted,
} from "../server/auth/login-service";
import { digest } from "../server/auth/oidc-credentials";
import { providerConfigSchema } from "../server/auth/oidc-config";

const actor = "login-fixture-seed";
/** Reserved documentation domain: an account under it is fixture data, which is how a page marks it as test. */
const FIXTURE_EMAIL_DOMAIN = "example.com";

export type FixtureAccount = {
  email: string;
  name: string;
  /** The exact scope set the account holds once the stack is seeded. */
  scopeKeys: readonly string[];
};

/** The administrator the installation writes itself, with the scopes `commitInstallation` grants. */
const ADMIN_ACCOUNT: FixtureAccount = {
  email: `alice@${FIXTURE_EMAIL_DOMAIN}`,
  name: "Alice E2E",
  scopeKeys: [ADMIN_SCOPE_KEY, LOGIN_SCOPE_KEY],
};

/** The account that can sign in and nothing else, so the refusal path has a real visitor. */
const NON_ADMIN_ACCOUNTS: readonly FixtureAccount[] = [
  { email: `carol@${FIXTURE_EMAIL_DOMAIN}`, name: "Carol Fixture", scopeKeys: [LOGIN_SCOPE_KEY] },
];

/** Every account the dev/e2e stack logs in as. */
export const FIXTURE_ACCOUNTS: readonly FixtureAccount[] = [ADMIN_ACCOUNT, ...NON_ADMIN_ACCOUNTS];

/**
 * Ensures one account exists with its declared scopes. Existing rows are read, never updated, so an
 * installed administrator keeps exactly the identity and grants the installation wrote.
 */
async function ensureFixtureAccount(account: FixtureAccount): Promise<void> {
  await db.$transaction(async (tx) => {
    const scopes = await tx.scope.findMany({
      where: { key: { in: [...account.scopeKeys] } },
      select: { id: true, key: true },
    });
    const missing = account.scopeKeys.filter((key) => !scopes.some((scope) => scope.key === key));
    if (missing.length > 0)
      throw new Error(
        `Fixture account ${account.email} needs the missing scope ${missing.join(", ")}.`,
      );
    const normalizedEmail = account.email.trim().toLowerCase();
    if (!(await tx.user.findUnique({ where: { email: normalizedEmail } })))
      await tx.user.create({
        data: { id: randomUUID(), email: normalizedEmail, name: account.name, emailVerified: true },
      });
    const assignment =
      (await tx.emailScopeAssignment.findUnique({ where: { normalizedEmail } })) ??
      (await tx.emailScopeAssignment.create({
        data: { normalizedEmail, createdBy: actor, updatedBy: actor },
      }));
    for (const scope of scopes)
      await tx.emailScopeGrant.upsert({
        where: { assignmentId_scopeId: { assignmentId: assignment.id, scopeId: scope.id } },
        create: { assignmentId: assignment.id, scopeId: scope.id, createdBy: actor },
        update: {},
      });
  });
}

/** Adds the non-admin accounts; the administrator is the installation's, so this never mints one. */
export async function seedFixtureAccounts(): Promise<void> {
  for (const account of NON_ADMIN_ACCOUNTS) await ensureFixtureAccount(account);
}

async function seedLoginFixture(): Promise<void> {
  // Explicit dev seed only. Production startup never imports this file or reads fixture credentials.
  if (!["development", "e2e"].includes(process.env.WELDALL_DEPLOYMENT_MODE ?? ""))
    throw new Error("Login fixtures require explicit development/e2e deployment mode.");
  try {
    if (!(await installationCompleted())) {
      const config = providerConfigSchema.parse({
        name: "Development fixture",
        buttonLabel: "Development login",
        buttonColor: "#2563eb",
        issuer: "https://dev-idp.seibert.localdev",
        clientId: process.env.DEV_IDP_CLIENT_ID,
        clientSecret: process.env.DEV_IDP_CLIENT_SECRET,
        tokenEndpointAuthMethod: "client_secret_post",
        allowedEmailDomains: [FIXTURE_EMAIL_DOMAIN],
      });
      await completeVerifiedAttempt(
        {
          id: randomUUID(),
          state: "dev-seed",
          providerId: await firstProviderId(),
          providerVersion: null,
          mode: "setup",
          encryptedPayload: "",
          payload: {
            config,
            nonce: "dev-seed",
            verifier: "dev-seed",
            adminEmail: ADMIN_ACCOUNT.email,
            setupTokenHash: digest(process.env.WELDALL_SETUP_TOKEN ?? ""),
            returnTo: "/",
          },
        },
        {
          issuer: config.issuer,
          subject: "dev-alice",
          email: ADMIN_ACCOUNT.email,
          name: ADMIN_ACCOUNT.name,
        },
      );
    }
    await seedFixtureAccounts();
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await seedLoginFixture();
