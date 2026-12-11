import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { db, STATISTICS_SCOPE_KEY } from "@weldall/db";
import {
  ADMIN_SCOPE_KEY,
  countVerifiedAdminEmails,
  requireAdminUser,
} from "@/server/admin/service";
import { auth } from "@/server/auth/auth";
import { PublicPage } from "../_components/public-page";
import { GrantScopeLink, RequestAccess } from "../_components/request-access";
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
 * Who receives the request line. The grant lives on the scope assignments page, so that is the
 * recipient the reader can act on, and Weldall keeps no request queue behind the copy.
 */
export const REQUEST_RECIPIENT =
  "Send it to a person who can open scope assignments in this deployment. Weldall keeps no request queue, so this page only copies the sentence and your browser remembers that you asked.";

/**
 * The address the preview puts in the sample request. An administrator opens this page to read the
 * denial a person reported, so the sample names that person rather than the administrator reading it.
 */
export const PREVIEW_REQUESTER = "the person who sends this request";

/**
 * The denial this page serves, taken from the guard that produced it. `app/admin/layout.tsx`
 * redirects here when `requireAdminUser` refuses the session, so the page asks that same guard
 * again rather than assuming a verdict. The scope key travels with the guard, not with the visitor.
 */
export const ADMIN_DENIAL = {
  scopeKey: ADMIN_SCOPE_KEY,
  route: "/admin",
  guard: requireAdminUser,
} as const;

/** The scope the guard refuses this session, or `null` when the session passes it. */
export async function denialScopeFor(session: { id: string }): Promise<RequestableScope | null> {
  try {
    await ADMIN_DENIAL.guard(session.id);
    return null;
  } catch {
    return ADMIN_DENIAL.scopeKey;
  }
}

/**
 * The granter check both denial surfaces share: a reader holding `weldall:administer` can grant the
 * scope they were refused, so the surface links the assignment page instead of a message to send.
 * Asked through the same guard that produced the denial, never inferred from the route.
 */
export async function canGrantScopes(session: { id: string }): Promise<boolean> {
  try {
    await ADMIN_DENIAL.guard(session.id);
    return true;
  } catch {
    return false;
  }
}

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
 * The denial body every denial page shares. The request line is one component, fed from the session
 * email and the fixed scope map; it names the role that grants, never an administrator's address.
 */
export function AccessDeniedNotice({
  email,
  freshInstall,
  scopeKey,
  canGrant = false,
  preview = false,
}: {
  email: string;
  freshInstall: boolean;
  scopeKey: RequestableScope;
  /** Set by {@link canGrantScopes}; the default keeps the request for a reader who cannot grant. */
  canGrant?: boolean;
  /** Set by the page when an administrator opens it to read the screen a denied person reports. */
  preview?: boolean;
}) {
  const { heading, route, purpose } = REQUESTABLE_SCOPES[scopeKey];
  const explanation = preview
    ? `You hold ${ADMIN_SCOPE_KEY}, so this is the page a person without ${scopeKey} sees. The request below is the text they would send.`
    : freshInstall
      ? `Your verified email does not have the ${scopeKey} scope. This installation has no administrator yet: the first administrator is created by the setup flow.`
      : canGrant
        ? `Your verified email does not have the ${scopeKey} scope. You hold ${ADMIN_SCOPE_KEY}, so you can grant it yourself.`
        : `Your verified email does not have the ${scopeKey} scope. An administrator must grant it before you can ${purpose}.`;

  return (
    <VStack gap={4} hAlign="start">
      <Heading level={1}>{heading}</Heading>
      {/* A refusal is about one account: naming it lets the reader see they signed in as the
          wrong person instead of asking an administrator for a scope they already hold. */}
      <Text color="secondary">{`Signed in as ${email}`}</Text>
      <Text color="secondary">{explanation}</Text>
      {freshInstall ? null : canGrant ? (
        <GrantScopeLink scopes={[scopeKey]} />
      ) : (
        <>
          <RequestAccess
            email={preview ? PREVIEW_REQUESTER : email}
            route={route}
            scopes={[scopeKey]}
          />
          <Text color="secondary">{REQUEST_RECIPIENT}</Text>
        </>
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

  const scopeKey = await denialScopeFor(session.user);
  if (!scopeKey) {
    // An administrator keeps the page: a support agent reads the denial a user reports, and a
    // redirect to the overview would hide the screen they asked for.
    return (
      <PublicPage>
        <AccessDeniedNotice
          email={session.user.email}
          freshInstall={false}
          scopeKey={ADMIN_DENIAL.scopeKey}
          preview
        />
      </PublicPage>
    );
  }

  // Only the fresh-install copy needs the administrator count, so it is read after the verdict.
  const freshInstall = await hasNoAdministrators();

  return (
    <PublicPage>
      <AccessDeniedNotice
        email={session.user.email}
        freshInstall={freshInstall}
        scopeKey={scopeKey}
      />
    </PublicPage>
  );
}
