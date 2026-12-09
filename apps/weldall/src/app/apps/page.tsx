import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { isAdminEmail } from "@/server/admin/service";
import { agentsOffered } from "@/server/agents/service";
import { appsOffered, listVisibleApps, ownerLabel, reviewDueSoon } from "@/server/apps/service";
import { auth } from "@/server/auth/auth";
import { getEffectiveCliLogoUrls } from "@/server/branding";
import { refreshDueCatalogs } from "@/server/skills/catalogs";
import { canViewStatistics } from "@/server/statistics/access";
import { AppDirectory } from "../_components/app-directory";
import { DirectoryHeader } from "../_components/directory-header";
import { DirectoryUserMenu } from "../_components/directory-user-menu";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Apps" };

/**
 * The apps the signed-in person may see: their own, and those shared with a permission they hold
 * (`listVisibleApps`, the list a client gets from `GET /api/me/apps`). Read-only.
 */
export default async function AppsPage() {
  const [logoUrls, session] = await Promise.all([
    getEffectiveCliLogoUrls(),
    auth.api.getSession({ headers: await headers() }),
  ]);
  if (!session?.user.email) redirect("/login");

  after(() => refreshDueCatalogs());
  const [{ items }, isAdmin, canSeeStatistics, showAgents, showApps] = await Promise.all([
    listVisibleApps({ id: session.user.id, email: session.user.email }),
    isAdminEmail(session.user.email),
    canViewStatistics(session.user.email),
    agentsOffered(),
    appsOffered(),
  ]);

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
        {items.length ? (
          <AppDirectory
            apps={items.map((app) => ({
              id: app.id,
              name: app.name,
              description: app.description,
              own: app.own,
              hasOwner: app.hasOwner,
              owner: ownerLabel(app),
              scopes: app.scopes,
              resource: { key: app.source.key, name: app.source.name },
              repository: app.repository?.name ?? null,
              running: app.url !== null,
              updatedAt: app.updatedAt,
              expired: app.expired,
              dueSoon: reviewDueSoon(app),
            }))}
          />
        ) : (
          // Nothing published yet: say so and name the switch, rather than claiming nothing is
          // shared. The control is the one /admin/resources labels exactly as quoted here.
          <section aria-label="Apps" className="skill-directory-layout">
            <div className="skill-directory-results">
              <div className="skill-directory-results-heading">
                <h1>All apps</h1>
              </div>
              <div className="skill-directory-empty">
                <h2>No apps are published yet</h2>
                <p>
                  Apps stay off until a resource publishes them. An administrator turns on “Discover
                  apps from this resource” on that resource; the people who own an app, or hold one
                  of the permissions it is shared with, then see it here.
                </p>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
