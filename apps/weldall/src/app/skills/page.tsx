import type { Metadata } from "next";
import { after } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@weldall/db";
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
import {
  SkillDirectory,
  SkillDirectoryRecent,
  SkillDirectorySearch,
  type RecentSkill,
  type SkillScopeMeanings,
} from "../_components/skill-directory";
import { SKILLS_TITLE_ID } from "../_components/skill-directory-orientation";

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

/**
 * What each missing scope allows and the resource that publishes it, so a locked card explains the
 * keys it names instead of printing them alone. A failed read costs the explanation, not the page.
 */
async function loadScopeMeanings(
  skills: ReadonlyArray<{ missingScopes: readonly string[] }>,
): Promise<SkillScopeMeanings> {
  const keys = [...new Set(skills.flatMap((skill) => skill.missingScopes))];
  if (keys.length === 0) return {};

  try {
    const resources = await db.downstreamResource.findMany({
      where: { enabled: true, scopes: { some: { scope: { key: { in: keys } } } } },
      orderBy: { name: "asc" },
      select: {
        name: true,
        scopes: {
          where: { scope: { key: { in: keys } } },
          select: { scope: { select: { key: true, description: true } } },
        },
      },
    });
    const meanings: SkillScopeMeanings = {};
    for (const resource of resources) {
      for (const { scope } of resource.scopes) {
        // A scope several resources publish keeps the first name: the list stays one line per key.
        meanings[scope.key] ??= { allows: scope.description, resource: resource.name };
      }
    }
    return meanings;
  } catch {
    return {};
  }
}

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
  const [retrievalCounts, scopeMeanings] = await Promise.all([
    getSkillRetrievalCountsBySlugs(skills.map(({ slug }) => slug)),
    loadScopeMeanings(skills),
  ]);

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

  // The band's rail reads the directory query in the browser, so it gets the fields it filters on
  // and nothing else: the whole list and its icon nodes are not serialized a second time.
  const recentSkills: RecentSkill[] = directorySkills.map((skill) => ({
    slug: skill.slug,
    title: skill.title,
    preview: skill.preview,
    requiredScopes: skill.requiredScopes,
    available: skill.available,
    missingScopes: skill.missingScopes,
    updatedAt: skill.updatedAt,
    ...(skill.meta ? { meta: skill.meta } : {}),
    source: skill.source,
  }));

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
        {/* The first screen a signed-in person sees, so the product names the outcome before the
            list, and the plumbing sentence follows it rather than opening the page. */}
        <p className="mb-6 mt-0 max-w-prose text-sm leading-relaxed">
          Your team runs prepared agent tasks against company systems; Weldall decides who may use
          which ones and records what was used.
        </p>
        <p className="mb-6 mt-0 max-w-prose text-sm leading-relaxed">
          Weldall is the access layer between your agents and your company&apos;s APIs: it publishes
          the skills those agents can use and decides which scopes each person, group and machine
          holds.
        </p>
        {/* The band the skills page has always had, with its rail passed in as the one client
            piece: the rail reads the directory query, and the rest is static on the server. */}
        <section className="skill-directory-intro">
          <div>
            <div aria-labelledby={SKILLS_TITLE_ID} role="region">
              <h1 id={SKILLS_TITLE_ID}>Skills</h1>
              <p>
                This directory lists the agent skills this deployment publishes, with a lock on the
                ones your scopes do not unlock yet.
              </p>
            </div>
            <SkillDirectorySearch />
            {directorySkills.some((skill) => skill.available) ? null : (
              <p>
                No skill is available to you yet: an administrator grants the scopes a skill
                requires. See{" "}
                <a className="underline" href="/scopes">
                  your scopes
                </a>{" "}
                for what you hold.
              </p>
            )}
            <SkillDirectoryRecent skills={recentSkills} />
          </div>
        </section>
        {/* The one next action a first-time visitor needs, stated before the list asks for a choice.
            The second sentence is the same step for a reader with no terminal. */}
        <p className="mb-6 mt-0 max-w-prose text-sm leading-relaxed">
          Next, install the Weldall CLI: the{" "}
          <a className="underline" href="/install">
            install guide
          </a>{" "}
          has the install and login steps. No terminal? Open{" "}
          <a className="underline" href="/resources">
            your resources
          </a>{" "}
          in the browser: that page shows which company systems your account can reach.
        </p>
        <SkillDirectory
          canGrant={canGrant}
          counts={counts}
          retrievalCounts={retrievalCounts}
          scopeMeanings={scopeMeanings}
          skills={directorySkills}
        />
      </main>
    </div>
  );
}
