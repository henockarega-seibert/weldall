import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { db, STATISTICS_SCOPE_KEY } from "@weldall/db";
import { ADMIN_SCOPE_KEY, countVerifiedAdminEmails } from "@/server/admin/service";
import { auth } from "@/server/auth/auth";
import { PublicPage } from "../_components/public-page";
import { SignOutButton } from "./sign-out-button";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Access denied",
};

/**
 * The scopes a denial page may ask for, with the route that needs them. A fixed map, so a request
 * line can never be built from a scope key or a path a visitor supplies.
 */
const REQUESTABLE_SCOPES = {
  [ADMIN_SCOPE_KEY]: {
    heading: "Administrator access required",
    route: "/admin",
    purpose: "open the administration area",
  },
  [STATISTICS_SCOPE_KEY]: {
    heading: "Statistics access required",
    route: "/statistics",
    purpose: "see statistics",
  },
} as const;

export type RequestableScope = keyof typeof REQUESTABLE_SCOPES;

/**
 * True when no verified person holds `weldall:administer`, counted the way the last-administrator
 * guard counts them. Setup grants the first administrator by email assignment, so zero means the
 * setup flow has not finished.
 */
export async function hasNoAdministrators(): Promise<boolean> {
  const [admins, users] = await Promise.all([
    db.emailScopeAssignment.findMany({
      where: { grants: { some: { scope: { key: ADMIN_SCOPE_KEY } } } },
      select: { normalizedEmail: true },
    }),
    db.user.findMany({ where: { emailVerified: true }, select: { email: true } }),
  ]);
  return (
    countVerifiedAdminEmails(
      admins.map(({ normalizedEmail }) => normalizedEmail),
      users.map(({ email }) => email),
    ) === 0
  );
}

/**
 * The denial body every denial page shares. The request line is built from the session email and
 * the fixed scope map; it names the role, never an administrator.
 */
export function AccessDeniedNotice({
  email,
  freshInstall,
  scopeKey,
}: {
  email: string;
  freshInstall: boolean;
  scopeKey: RequestableScope;
}) {
  const { heading, route, purpose } = REQUESTABLE_SCOPES[scopeKey];
  const explanation = freshInstall
    ? `Your verified email does not have the ${scopeKey} scope. This installation has no administrator yet: the first administrator is created by the setup flow.`
    : `Your verified email does not have the ${scopeKey} scope. An administrator must grant it before you can ${purpose}.`;
  const request = `Please grant the ${scopeKey} scope to ${email} so I can open ${route}. Send this to a Weldall administrator.`;

  return (
    <VStack gap={4} hAlign="start">
      <Heading level={1}>{heading}</Heading>
      <Text color="secondary">{explanation}</Text>
      {freshInstall ? null : (
        <code className="block select-all whitespace-pre-wrap font-mono">{request}</code>
      )}
      <SignOutButton />
      <Link href="/skills" className="underline">
        Back to skills
      </Link>
    </VStack>
  );
}

export default async function AccessDeniedPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user.email) redirect("/login");
  const freshInstall = await hasNoAdministrators();

  return (
    <PublicPage>
      <AccessDeniedNotice
        email={session.user.email}
        freshInstall={freshInstall}
        scopeKey={ADMIN_SCOPE_KEY}
      />
    </PublicPage>
  );
}
