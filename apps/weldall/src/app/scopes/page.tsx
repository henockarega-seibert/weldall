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
import { DirectoryHeader } from "../_components/directory-header";
import { ScopeDirectoryTable } from "../_components/directory-table";
import { DirectoryUserMenu } from "../_components/directory-user-menu";
import { RequestAccess } from "../_components/request-access";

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
  const missingCount = total - scopes.length;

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
        <section aria-label="Scopes" className="directory-table-layout">
          <ScopeDirectoryTable scopes={scopes} selectedKey={selectedKey} />
          <p className="skill-detail-muted">
            {`The table lists the scopes you hold. You hold ${scopes.length} of ${total} scopes in this deployment. Scopes you do not hold are granted by an administrator.`}
          </p>
          {missingCount > 0 ? (
            // The shared block takes scope labels, so this asks for one generic missing scope rather
            // than naming keys the viewer does not hold.
            // shortcut: the block cannot word a keyless plural request, upgrade when it can.
            <RequestAccess email={session.user.email} route="/scopes" scopes={["missing"]} />
          ) : null}
        </section>
      </main>
    </div>
  );
}
