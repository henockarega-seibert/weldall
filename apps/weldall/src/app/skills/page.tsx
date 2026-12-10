import type { Metadata } from "next";
import { after } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminEmail, requireAdminUser } from "@/server/admin/service";
import { auth } from "@/server/auth/auth";
import { getEffectiveCliLogoUrls } from "@/server/branding";
import { resolveLucideIconNode } from "@/server/skills/appearance-icons";
import { resolveBrandIcon } from "@/server/skills/brand-icons";
import { refreshDueCatalogs } from "@/server/skills/catalogs";
import { listVisibleSkills } from "@/server/skills/service";
import { getSkillRetrievalCountsBySlugs } from "@/server/skills/retrieval-metrics";
import { agentsOffered } from "@/server/agents/service";
import { appsOffered } from "@/server/apps/service";
import { canViewStatistics } from "@/server/statistics/access";
import { DirectoryHeader } from "../_components/directory-header";
import { DirectoryUserMenu } from "../_components/directory-user-menu";
import { SkillDirectory } from "../_components/skill-directory";
import { SkillDirectoryOrientation } from "../_components/skill-directory-orientation";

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

export const metadata: Metadata = { title: "Skills" };

export default async function SkillsPage() {
  const [logoUrls, session] = await Promise.all([
    getEffectiveCliLogoUrls(),
    auth.api.getSession({ headers: await headers() }),
  ]);
  if (!session?.user.email) redirect("/login");

  after(() => refreshDueCatalogs());
  const [{ items: skills, counts }, isAdmin, canSeeStatistics, showAgents, showApps, canGrant] =
    await Promise.all([
      listVisibleSkills(session.user.email),
      isAdminEmail(session.user.email),
      canViewStatistics(session.user.email),
      agentsOffered(),
      appsOffered(),
      // The same granter check /statistics runs, so a locked card offers the grant to the reader
      // who can make it instead of a sentence to send to themselves.
      canGrantFor(session.user),
    ]);
  const retrievalCounts = await getSkillRetrievalCountsBySlugs(skills.map(({ slug }) => slug));

  const directorySkills = await Promise.all(
    skills.map(async (skill) => {
      const iconNode = await resolveLucideIconNode(skill.meta?.appearance?.icon);
      const brand = resolveBrandIcon(skill.meta?.appearance?.brandIcon);
      return {
        ...skill,
        ...(iconNode ? { appearanceIconNode: iconNode } : {}),
        ...(brand ? { appearanceBrand: { hex: brand.hex, path: brand.path } } : {}),
      };
    }),
  );

  return (
    <div className="skill-directory-page">
      <DirectoryHeader logoUrls={logoUrls}>
        <DirectoryUserMenu
          email={session.user.email}
          isAdmin={isAdmin}
          canViewStatistics={canSeeStatistics}
          showAgents={showAgents}
          showApps={showApps}
        />
      </DirectoryHeader>
      <main className="skill-directory-main">
        {/* The first screen a signed-in person sees, so the product names itself before the list. */}
        <p className="mb-6 mt-0 max-w-prose text-sm leading-relaxed">
          Weldall is the access layer between your agents and your company&apos;s APIs: it publishes
          the skills those agents can use and decides which scopes each person, group and machine
          holds.
        </p>
        <SkillDirectoryOrientation skills={directorySkills} />
        <SkillDirectory
          canGrant={canGrant}
          counts={counts}
          retrievalCounts={retrievalCounts}
          skills={directorySkills}
        />
      </main>
    </div>
  );
}
