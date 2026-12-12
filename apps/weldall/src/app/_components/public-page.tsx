import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { Link } from "@astryxdesign/core/Link";
import { isAdminEmail } from "@/server/admin/service";
import { auth } from "@/server/auth/auth";
import { getEffectiveCliLogoUrls } from "@/server/branding";
import { agentsOffered } from "@/server/agents/service";
import { appsOffered } from "@/server/apps/service";
import { canViewStatistics } from "@/server/statistics/access";
import { mainContentProps } from "@/lib/skip-link";
import { DirectoryHeader } from "./directory-header";
import { DirectoryUserMenu } from "./directory-user-menu";

/**
 * Shared shell for public (non-admin) pages: the directory header with
 * browse nav + account menu, plus a main slot for page content.
 *
 * `requiresSession={false}` is for a page that must answer without a session.
 * The 404 uses it so an unmatched URL stays a 404 instead of bouncing to the
 * login page: the shell keeps the header and a sign-in link, and the
 * session-only lookups are skipped.
 */
export async function PublicPage({
  children,
  requiresSession = true,
}: {
  children?: React.ReactNode;
  requiresSession?: boolean;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  const email = session?.user.email;
  if (!email && requiresSession) redirect("/login");

  const [logoUrls, isAdmin, canSeeStatistics, showAgents, showApps] = await Promise.all([
    getEffectiveCliLogoUrls(),
    email ? isAdminEmail(email) : false,
    email ? canViewStatistics(email) : false,
    email ? agentsOffered() : false,
    email ? appsOffered() : false,
  ]);

  return (
    <div className="public-page">
      <DirectoryHeader
        logoUrls={logoUrls}
        browse={
          email ? { canViewStatistics: canSeeStatistics, isAdmin, showAgents, showApps } : undefined
        }
      >
        {email ? (
          <DirectoryUserMenu
            email={email}
            isAdmin={isAdmin}
            canViewStatistics={canSeeStatistics}
            showAgents={showAgents}
            showApps={showApps}
          />
        ) : (
          <Link href="/login" className="underline">
            Sign in
          </Link>
        )}
      </DirectoryHeader>
      {/* The header's skip link targets the landmark these attributes name. */}
      <main className="public-page-main" {...mainContentProps}>
        {children}
      </main>
    </div>
  );
}
