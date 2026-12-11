import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { STATISTICS_SCOPE_KEY } from "@weldall/db";
import { isAdminEmail } from "@/server/admin/service";
import { auth } from "@/server/auth/auth";
import { getEffectiveCliLogoUrls } from "@/server/branding";
import { agentsOffered } from "@/server/agents/service";
import { appsOffered } from "@/server/apps/service";
import { canViewStatistics } from "@/server/statistics/access";
import {
  STATISTICS_INTERVAL_COOKIE,
  resolveStatisticsInterval,
} from "@/server/statistics/interval";
import { getUsageStatistics } from "@/server/statistics/service";
import { AccessDeniedNotice, canGrantScopes, hasNoAdministrators } from "../access-denied/page";
import { AdminFrame } from "../_components/admin-frame";
import { DirectoryHeader } from "../_components/directory-header";
import { DirectoryUserMenu } from "../_components/directory-user-menu";
import { StatisticsDashboard } from "../_components/statistics-dashboard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Statistics",
};

export default async function StatisticsPage({
  searchParams,
}: {
  searchParams: Promise<{ interval?: string | string[] }>;
}) {
  const [logoUrls, session] = await Promise.all([
    getEffectiveCliLogoUrls(),
    auth.api.getSession({ headers: await headers() }),
  ]);
  if (!session?.user.email) redirect("/login");

  const [isAdmin, canSeeStatistics, showAgents, showApps, params, cookieStore] = await Promise.all([
    isAdminEmail(session.user.email),
    canViewStatistics(session.user.email),
    agentsOffered(),
    appsOffered(),
    searchParams,
    cookies(),
  ]);
  const interval = resolveStatisticsInterval(
    params.interval,
    cookieStore.get(STATISTICS_INTERVAL_COOKIE)?.value,
  );
  // A failed server render leaves the first load to the client query instead of failing the page.
  const statistics = canSeeStatistics ? await getUsageStatistics(interval).catch(() => null) : null;
  // Only the denial copy changes on a fresh install, so the count runs only when access is denied.
  const freshInstall = canSeeStatistics ? false : await hasNoAdministrators();
  // The same granter check /access-denied uses, so an administrator is never told to ask themselves.
  const canGrant = canSeeStatistics ? false : await canGrantScopes(session.user);

  const content = canSeeStatistics ? (
    <StatisticsDashboard initialInterval={interval} initialStatistics={statistics} />
  ) : (
    // The denial states the requirement once and leaves the request with an administrator:
    // whether an administrator may grant themselves a read-only scope is a policy question
    // this page does not answer.
    <AccessDeniedNotice
      canGrant={canGrant}
      email={session.user.email}
      freshInstall={freshInstall}
      scopeKey={STATISTICS_SCOPE_KEY}
    />
  );

  // An administrator reaches this page from the admin shell's own Statistics entry, so the page
  // keeps that shell and the navigation they came from, granted or refused. A reader without
  // administration keeps the directory shell: the admin nav is a wall of refusals for them.
  if (isAdmin) return <AdminFrame>{content}</AdminFrame>;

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
      <main className="public-page-main">{content}</main>
    </div>
  );
}
