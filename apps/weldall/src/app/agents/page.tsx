import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { Heading } from "@astryxdesign/core/Heading";
import { isAdminEmail } from "@/server/admin/service";
import {
  agentContent,
  agentsOffered,
  listVisibleAgents,
  sharedByLabel,
} from "@/server/agents/service";
import { appsOffered } from "@/server/apps/service";
import { auth } from "@/server/auth/auth";
import { getEffectiveCliLogoUrls } from "@/server/branding";
import { refreshDueCatalogs } from "@/server/skills/catalogs";
import { canViewStatistics } from "@/server/statistics/access";
import { AgentDirectory } from "../_components/agent-directory";
import { DirectoryHeader } from "../_components/directory-header";
import { DirectoryUserMenu } from "../_components/directory-user-menu";
import { RequestAccess } from "../_components/request-access";

/** The list that opens a resource, where an administrator turns discovery on. */
const RESOURCES_ROUTE = "/admin/resources";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Agents" };

/**
 * The agents shared with the signed-in person: their own, and those shared with a permission they
 * hold (`listVisibleAgents`, the list a client gets from `GET /api/me/agents`). Read-only: an
 * agent is made, changed and started in the client.
 */
export default async function AgentsPage() {
  const [logoUrls, session] = await Promise.all([
    getEffectiveCliLogoUrls(),
    auth.api.getSession({ headers: await headers() }),
  ]);
  if (!session?.user.email) redirect("/login");

  after(() => refreshDueCatalogs());
  const [{ items }, isAdmin, canSeeStatistics, showAgents, showApps] = await Promise.all([
    listVisibleAgents({ id: session.user.id, email: session.user.email }),
    isAdminEmail(session.user.email),
    canViewStatistics(session.user.email),
    agentsOffered(),
    appsOffered(),
  ]);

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
        {items.length ? (
          <AgentDirectory
            agents={items.map((agent) => ({
              id: agent.id,
              name: agent.name,
              description: agent.description,
              own: agent.own,
              sharedBy: sharedByLabel(agent),
              scopes: agent.scopes,
              resource: { key: agent.source.key, name: agent.source.name },
              updatedAt: agent.updatedAt,
              expired: agent.expired,
              skills: agentContent(agent.config)?.chosen?.skills ?? [],
            }))}
          />
        ) : (
          // Nothing published yet: say so and name the switch where it actually lives, on the
          // resource's own page in Resources. The resources list has no such control.
          <section aria-label="Agents" className="skill-directory-layout">
            <div className="skill-directory-results">
              <Heading className="mb-4" level={1}>
                All agents
              </Heading>
              <div className="skill-directory-empty">
                {/* One heading on the page, the level-1 above: this is the answer, not a section. */}
                <p className="text-lg font-semibold">No agents are published yet</p>
                <p>
                  Agents stay off until an administrator turns on “Discover agents from this
                  resource” on a resource’s page in{" "}
                  {isAdmin ? (
                    <a className="underline" href={RESOURCES_ROUTE}>
                      Resources
                    </a>
                  ) : (
                    "Resources"
                  )}
                  . Agents that resource publishes, and that you own or hold a permission for, then
                  appear here.
                </p>
                {/* A reader who cannot open the switch is given the request instead of a refusal. */}
                {isAdmin ? null : (
                  <div className="text-left">
                    <RequestAccess
                      ask="enable “Discover agents from this resource” on a resource’s page in Resources so I can see the agents my team publishes"
                      email={session.user.email}
                      route="/agents"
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
