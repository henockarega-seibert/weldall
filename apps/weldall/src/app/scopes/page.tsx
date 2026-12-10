import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminEmail, requireAdminUser } from "@/server/admin/service";
import { auth } from "@/server/auth/auth";
import { getEffectiveCliLogoUrls } from "@/server/branding";
import { countDirectoryScopes, listDirectoryScopes } from "@/server/directory/search";
import { agentsOffered } from "@/server/agents/service";
import { appsOffered } from "@/server/apps/service";
import { canViewStatistics } from "@/server/statistics/access";
import { DirectoryHeader, DirectoryListHeader } from "../_components/directory-header";
import { ScopeDirectoryTable } from "../_components/directory-table";
import { DirectoryUserMenu } from "../_components/directory-user-menu";
import { GrantScopeLink } from "../_components/request-access";

export const dynamic = "force-dynamic";

/**
 * The granter check `/statistics` runs, asked through the guard that produces a denial rather than
 * inferred from the route. A refusal, or a guard that cannot answer, means no grant is offered.
 */
async function canGrantFor(user: { id: string }): Promise<boolean> {
  try {
    await requireAdminUser(user.id);
    return true;
  } catch {
    return false;
  }
}

export const metadata: Metadata = { title: "Scopes" };

export default async function ScopesPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string | string[] }>;
}) {
  const [logoUrls, session] = await Promise.all([
    getEffectiveCliLogoUrls(),
    auth.api.getSession({ headers: await headers() }),
  ]);
  if (!session?.user.email) redirect("/login");

  const [scopes, total, isAdmin, canSeeStatistics, showAgents, showApps, canGrant, params] =
    await Promise.all([
      listDirectoryScopes(session.user.email),
      countDirectoryScopes(),
      isAdminEmail(session.user.email),
      canViewStatistics(session.user.email),
      agentsOffered(),
      appsOffered(),
      // The same granter check /statistics runs: a reader holding weldall:administer is not told
      // that an administrator must grant the scopes they can grant themselves.
      canGrantFor(session.user),
      searchParams,
    ]);
  const selectedKey = typeof params.scope === "string" ? params.scope : undefined;
  // The page names no single scope, so the grant link opens the whole assignment list.
  const qualifier = `The table lists the scopes you hold. You hold ${scopes.length} of ${total} scopes in this deployment. ${
    canGrant
      ? "You hold the administrator scope, so you can grant the others yourself."
      : "Scopes you do not hold are granted by an administrator."
  }`;

  return (
    <div className="public-page">
      <DirectoryHeader logoUrls={logoUrls}>
        <DirectoryUserMenu
          email={session.user.email}
          isAdmin={isAdmin}
          canViewStatistics={canSeeStatistics}
          showAgents={showAgents}
          showApps={showApps}
        />
      </DirectoryHeader>
      <main className="public-page-main">
        {/* One region, named by the heading inside it: the qualifier sits under that heading, so the
            count the reader meets first is inside the list it explains. */}
        <DirectoryListHeader qualifier={qualifier} title="Scopes">
          {/* No request action here: this page refuses nothing, so a reader who can grant is sent
              to the assignment list and a reader who cannot is told who grants. */}
          {canGrant ? <GrantScopeLink /> : null}
          <ScopeDirectoryTable scopes={scopes} selectedKey={selectedKey} />
        </DirectoryListHeader>
      </main>
    </div>
  );
}
