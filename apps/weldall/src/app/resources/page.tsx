import { Badge } from "@astryxdesign/core/Badge";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@weldall/db";
import { isAdminEmail, requireAdminUser } from "@/server/admin/service";
import { agentsOffered } from "@/server/agents/service";
import { appsOffered } from "@/server/apps/service";
import { auth } from "@/server/auth/auth";
import { getEffectiveCliLogoUrls } from "@/server/branding";
import { effectiveScopesFor } from "@/server/policy/resources";
import { canViewStatistics } from "@/server/statistics/access";
import { ColumnLegend, type ColumnLegendEntry } from "../admin/connections/connections-table";
import { ResizableTable } from "../admin/resizable-table";
import { StatusBadge } from "../admin/status-badge";
import { statusBadge } from "../admin/status-badge-state";
import { tableResultCountText } from "../admin/table-count";
import { DirectoryHeader } from "../_components/directory-header";
import { DirectoryUserMenu } from "../_components/directory-user-menu";
import { GrantScopeLink } from "../_components/request-access";

export const dynamic = "force-dynamic";

const resourcesColumnLegend: readonly ColumnLegendEntry[] = [
  ["Name", "is the resource's own name; it opens the resource's detail."],
  ["Description", "is the sentence the resource publishes about the scopes it supports."],
  [
    "Your access",
    "answers for you: Available to you when you hold at least one of the resource's scopes, and Locked when you hold none.",
  ],
];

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

export const metadata: Metadata = { title: "Resources" };

/**
 * The lock's own word and tone, read from the one status vocabulary. A reader who can grant gets
 * this marker without the badge's "ask an administrator" sentence: that reader is the administrator.
 */
const lockedState = statusBadge({ cause: "missing-permission", state: "disabled" });

interface ResourceRow {
  key: string;
  name: string;
  description: string;
  /** True when the viewer holds at least one scope: the same set the scopes page prints. */
  available: boolean;
  missingScopes: string[];
  /** The scopes this resource publishes, and how many of them the viewer holds. */
  totalScopes: number;
  heldCount: number;
  /** Read only for the detail view of a resource the viewer may reach. */
  resourceIdentifier: string;
}

/**
 * The one rule both resources pages print: whose holdings the counts are. The admin list counts the
 * same reader's scopes, so neither page may read as the deployment's access state.
 */
export const HOLDINGS_RULE =
  "The scopes on this page are yours: what you hold, out of the scopes each resource publishes.";

/**
 * What the counts leave out. A resource publishes a slice of the scopes a person can hold, so the
 * fraction is not a total, and the page says where the total is instead of letting a reader assume.
 */
export const HOLDINGS_SCOPE =
  "That is not your whole access: a scope no resource publishes is not counted here, and the Scopes page lists every scope you hold.";

/** The shared rule plus the words for the markers this page prints. */
export function holdingsNote(markers: string): string {
  return `${HOLDINGS_RULE} ${markers} ${HOLDINGS_SCOPE}`;
}

/**
 * How many of a resource's scopes the reader holds, so four of six never reads as full access.
 * The admin list prints the same count as a Held/Not held line per scope.
 */
export function holdingsCountText(held: number, total: number): string {
  if (total === 0) return "This resource publishes no scopes, so there is nothing here to hold.";
  const noun = total === 1 ? "scope" : "scopes";
  if (held === total) {
    return total === 1
      ? "You hold the one scope this resource publishes."
      : `You hold all ${total} scopes this resource publishes.`;
  }
  if (held === 0) return `You hold none of the ${total} ${noun} this resource publishes.`;
  return `You hold ${held} of ${total} ${noun} this resource publishes.`;
}

/**
 * S20: this page prints the reader's own access, so a grant line on it is a self-grant. The link
 * names the scopes; this sentence names who receives them, so the pair cannot read as a grant to
 * somebody else.
 */
export function grantRecipientText(email: string): string {
  return `These scopes go to your own access, ${email}, and to no one else.`;
}

const cellClassName = "border-b border-[color:var(--color-border)] px-3 py-2 align-middle";

/** The public list: names, descriptions and availability, never the internal address. */
async function loadResourceRows(email: string): Promise<ResourceRow[]> {
  const [resources, heldScopes] = await Promise.all([
    db.downstreamResource.findMany({
      where: { enabled: true },
      orderBy: [{ name: "asc" }, { key: "asc" }],
      select: {
        key: true,
        name: true,
        resourceIdentifier: true,
        scopes: {
          orderBy: { scope: { key: "asc" } },
          select: { scope: { select: { key: true, description: true } } },
        },
      },
    }),
    effectiveScopesFor(email),
  ]);
  const held = new Set<string>(heldScopes);
  return resources.map((resource) => {
    // A resource that publishes no scopes lists with an empty description.
    const scopes = (resource.scopes ?? []).map(({ scope }) => scope);
    const missingScopes = scopes.filter((scope) => !held.has(scope.key)).map((scope) => scope.key);
    return {
      key: resource.key,
      name: resource.name,
      description: scopes.map((scope) => scope.description).join(" "),
      available: missingScopes.length < scopes.length,
      missingScopes,
      totalScopes: scopes.length,
      heldCount: scopes.length - missingScopes.length,
      resourceIdentifier: resource.resourceIdentifier,
    };
  });
}

function formatMissingScopes(missingScopes: readonly string[]): string {
  const isSingle = missingScopes.length === 1;
  return `Missing ${isSingle ? "scope" : "scopes"}: ${missingScopes.join(", ")}. An administrator must grant ${
    isSingle ? "it" : "them"
  }.`;
}

export default async function ResourcesPage({
  searchParams,
}: {
  searchParams: Promise<{ resource?: string | string[] }>;
}) {
  const [logoUrls, session] = await Promise.all([
    getEffectiveCliLogoUrls(),
    auth.api.getSession({ headers: await headers() }),
  ]);
  if (!session?.user.email) redirect("/login");

  const [isAdmin, canSeeStatistics, showAgents, showApps, canGrant, params] = await Promise.all([
    isAdminEmail(session.user.email),
    canViewStatistics(session.user.email),
    agentsOffered(),
    appsOffered(),
    // The same granter check /statistics runs, so a locked row offers the grant to the reader who
    // can make it instead of naming an administrator they cannot reach.
    canGrantFor(session.user),
    searchParams,
  ]);
  const rows = await loadResourceRows(session.user.email);
  const selectedKey = typeof params.resource === "string" ? params.resource : undefined;
  const selected = rows.find((row) => row.key === selectedKey);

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
        <section className="directory-table-layout" aria-labelledby="resources-table-title">
          <Heading id="resources-table-title" level={1}>
            Resources
          </Heading>
          <Card>
            <p className="directory-table-empty">
              {holdingsNote(
                "Available to you means you hold at least one of them, and Locked means you hold none.",
              )}
              {isAdmin
                ? " You administer this marks a resource whose access you can change."
                : null}
            </p>
            <ColumnLegend entries={resourcesColumnLegend} />
            <ResizableTable
              className="directory-table"
              name="Resources table"
              status={
                <Text color="secondary" type="supporting">
                  {tableResultCountText(rows.length, false, { one: "resource", many: "resources" })}
                </Text>
              }
            >
              <thead>
                <tr>
                  <th className={cellClassName} scope="col">
                    Name
                  </th>
                  <th className={cellClassName} scope="col">
                    Description
                  </th>
                  <th className={cellClassName} scope="col">
                    Your access
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    data-selected={row.key === selectedKey ? "true" : undefined}
                    id={`directory-row-${row.key}`}
                    key={row.key}
                  >
                    <td className={cellClassName}>
                      <a
                        className="directory-table-name"
                        href={`/resources?resource=${encodeURIComponent(row.key)}`}
                      >
                        {row.name}
                      </a>
                    </td>
                    <td className={cellClassName}>{row.description}</td>
                    <td className={cellClassName}>
                      <div className="flex flex-wrap items-center gap-2">
                        {row.available ? (
                          <StatusBadge label="Available to you" state="enabled" />
                        ) : canGrant ? (
                          <Badge label={lockedState.label} variant={lockedState.tone} />
                        ) : (
                          <StatusBadge cause="missing-permission" state="disabled" />
                        )}
                        {/* The admin fact is its own marker, so the availability words keep
                            meaning exactly what the legend says they mean. */}
                        {isAdmin ? <Badge label="You administer this" variant="info" /> : null}
                        {/* Every scope the reader is missing, not only the whole resource: a
                            resource held in part still needs the rest of its scopes. */}
                        {canGrant && row.missingScopes.length > 0 ? (
                          <>
                            <GrantScopeLink scopes={row.missingScopes} />
                            {/* On its own line under the link, so the recipient reads with the
                                grant and not as another badge. */}
                            <p className="m-0 w-full max-w-prose text-sm leading-relaxed">
                              {grantRecipientText(session.user.email)}
                            </p>
                          </>
                        ) : null}
                      </div>
                      {/* The fraction qualifies the availability word above it, so a reader
                          holding four of six scopes does not read it as full access. */}
                      <p className="m-0 max-w-prose text-sm leading-relaxed">
                        {holdingsCountText(row.heldCount, row.totalScopes)}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </ResizableTable>
          </Card>
        </section>
        {selected ? (
          <section aria-labelledby="resource-detail-title" className="directory-table-layout">
            <div className="flex items-center justify-between gap-4">
              <Heading id="resource-detail-title" level={2}>
                {selected.name}
              </Heading>
              <a className="directory-table-empty" href="/resources">
                Back to resources
              </a>
            </div>
            <Card padding={6}>
              <p>{selected.description}</p>
              <dl>
                <div>
                  <dt>Resource ID</dt>
                  <dd>
                    <code>{selected.key}</code>
                  </dd>
                </div>
                {isAdmin || selected.available ? (
                  <div>
                    <dt>Internal address</dt>
                    <dd>
                      <code>{selected.resourceIdentifier}</code>
                    </dd>
                  </div>
                ) : null}
              </dl>
              {selected.available || selected.missingScopes.length === 0 ? null : canGrant ? (
                // The reader can grant, so nothing is sent to an administrator they are themselves.
                <>
                  <GrantScopeLink scopes={selected.missingScopes} />
                  <p className="m-0 max-w-prose text-sm leading-relaxed">
                    {grantRecipientText(session.user.email)}
                  </p>
                </>
              ) : (
                <p>{formatMissingScopes(selected.missingScopes)}</p>
              )}
            </Card>
          </section>
        ) : null}
      </main>
    </div>
  );
}
