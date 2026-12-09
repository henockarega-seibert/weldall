import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminEmail } from "@/server/admin/service";
import { auth } from "@/server/auth/auth";
import { getEffectiveCliLogoUrls } from "@/server/branding";
import { countDirectoryScopes, listDirectoryScopes } from "@/server/directory/search";
import { agentsOffered } from "@/server/agents/service";
import { appsOffered } from "@/server/apps/service";
import { canViewStatistics } from "@/server/statistics/access";
import { DirectoryHeader, DirectoryListHeader } from "../_components/directory-header";
import { ScopeDirectoryTable } from "../_components/directory-table";
import { DirectoryUserMenu } from "../_components/directory-user-menu";

export const dynamic = "force-dynamic";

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

  const [scopes, total, isAdmin, canSeeStatistics, showAgents, showApps, params] =
    await Promise.all([
      listDirectoryScopes(session.user.email),
      countDirectoryScopes(),
      isAdminEmail(session.user.email),
      canViewStatistics(session.user.email),
      agentsOffered(),
      appsOffered(),
      searchParams,
    ]);
  const selectedKey = typeof params.scope === "string" ? params.scope : undefined;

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
        <DirectoryListHeader
          qualifier={`The table lists the scopes you hold. You hold ${scopes.length} of ${total} scopes in this deployment. Scopes you do not hold are granted by an administrator.`}
          title="Scopes"
        >
          {/* No request action here: this page refuses nothing, so the grant is offered where a refusal happens. */}
          <ScopeDirectoryTable scopes={scopes} selectedKey={selectedKey} />
        </DirectoryListHeader>
      </main>
    </div>
  );
}
