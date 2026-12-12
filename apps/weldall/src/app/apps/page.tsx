import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { Heading } from "@astryxdesign/core/Heading";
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
import { RequestAccess } from "../_components/request-access";

/** The list that opens a resource, where an administrator turns discovery on. */
const RESOURCES_ROUTE = "/admin/resources";

export const dynamic = "force-dynamic";

// The admin list at /admin/apps keeps "Apps", so this tab names the whole directory.
export const metadata: Metadata = { title: "All apps" };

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
          <>
            {/* An app is not a consent record: say what it acts with, and that no approval is kept. */}
            <p className="mb-6 mt-0 max-w-prose text-sm leading-relaxed">
              An app acts with your scopes. It is published with a set of scopes; you see it because
              you hold one of them, and it can do nothing beyond them. Weldall keeps no approval
              record for an app: nothing here says you agreed to one, and there is nothing to
              withdraw. A card&apos;s review date comes from the resource and records no approval.
            </p>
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
          </>
        ) : (
          // Nothing published yet: say so and name the switch where it actually lives, on the
          // resource's own page in Resources. The resources list has no such control.
          <section aria-label="Apps" className="skill-directory-layout">
            <div className="skill-directory-results">
              <Heading className="mb-4" level={1}>
                All apps
              </Heading>
              <div className="skill-directory-empty">
                {/* One heading on the page, the level-1 above: this is the answer, not a section. */}
                <p className="text-lg font-semibold">No apps are published yet</p>
                <p>
                  Apps stay off until an administrator turns on “Discover apps from this resource”
                  on a resource’s page in{" "}
                  {isAdmin ? (
                    <a className="underline" href={RESOURCES_ROUTE}>
                      Resources
                    </a>
                  ) : (
                    "Resources"
                  )}
                  . Apps that resource publishes, and that you own or hold a permission for, then
                  appear here.
                </p>
                {/* A reader who cannot open the switch is given the request instead of a refusal. */}
                {isAdmin ? null : (
                  <div className="text-left">
                    <RequestAccess
                      ask="enable “Discover apps from this resource” on a resource’s page in Resources so I can see the apps my team publishes"
                      email={session.user.email}
                      route="/apps"
                    />
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
