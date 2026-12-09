import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { db } from "@weldall/db";
import type { AuditEventDto } from "@/lib/audit";
import { auditEventCopy, auditEventRowName, formatAuditTimestamp } from "@/lib/audit-event-labels";

/** listConnections() reads at most 200 rows, so a full page means "at least this many". */
const CONNECTION_LIST_LIMIT = 200;

export type AdminOverviewCounts = {
  users: number;
  resources: number;
  machineClients: number;
  connections: number;
};

const countLinks: Array<{ key: keyof AdminOverviewCounts; label: string; href: string }> = [
  { key: "users", label: "Users", href: "/admin/users" },
  { key: "resources", label: "Resources", href: "/admin/resources" },
  { key: "machineClients", label: "Machine clients", href: "/admin/machines" },
  { key: "connections", label: "Connections", href: "/admin/connections" },
];

function countLabel(key: keyof AdminOverviewCounts, count: number): string {
  return key === "connections" && count >= CONNECTION_LIST_LIMIT ? `${count}+` : String(count);
}

/** What the access chain holds. Counts only, so the front door states posture without a list. */
export type AccessChainCounts = {
  loginProviders: number;
  groupProviders: number;
  groupAssignments: number;
  scopeAssignments: number;
};

const accessChain: Array<{
  key: keyof AccessChainCounts;
  label: string;
  href: string;
  supplies: string;
  /** A step nobody has to take, because an email assignment covers the same job. */
  optional?: boolean;
}> = [
  {
    key: "loginProviders",
    label: "Login providers",
    href: "/admin/login-providers",
    supplies: "who signs in",
  },
  {
    key: "groupProviders",
    label: "Group providers",
    href: "/admin/group-providers",
    supplies: "which groups exist",
    optional: true,
  },
  {
    key: "groupAssignments",
    label: "Group assignments",
    href: "/admin/group-assignments",
    supplies: "which scopes a group holds",
    optional: true,
  },
  {
    key: "scopeAssignments",
    label: "Scope assignments",
    href: "/admin/assignments",
    supplies: "which scopes a person holds",
  },
];

/**
 * Read-only counts for the access chain. The overview answers "is team access configured yet",
 * which no list the page already loads can answer.
 */
export async function readAccessChain(): Promise<AccessChainCounts> {
  const [loginProviders, groupProviders, groupAssignments, scopeAssignments] = await Promise.all([
    db.loginProvider.count(),
    db.groupProvider.count(),
    db.groupScopeAssignment.count(),
    // The scope assignments list shows only addresses that hold a grant, so the count matches it.
    db.emailScopeAssignment.count({ where: { grants: { some: {} } } }),
  ]);
  return { loginProviders, groupProviders, groupAssignments, scopeAssignments };
}

/** The state of a chain step in words, so the chain reads as posture and not as a count. */
function accessState(optional: boolean, count: number): string {
  if (count > 0) return "Done";
  return optional ? "Optional" : "Needs action";
}

function accessDetail(count: number): string {
  return count > 0 ? `${count} configured` : "none configured";
}

export async function AdminOverview({
  counts,
  recentEvents,
}: {
  counts: AdminOverviewCounts;
  recentEvents: AuditEventDto[];
}) {
  const access = await readAccessChain();
  const events = recentEvents.slice(0, 5);
  return (
    <VStack gap={6} hAlign="stretch">
      <VStack gap={1} hAlign="stretch">
        <Heading level={1}>Overview</Heading>
        <Text color="secondary">What this deployment holds and what changed recently.</Text>
      </VStack>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {countLinks.map(({ key, label, href }) => {
          const count = countLabel(key, counts[key]);
          return (
            <Card key={key} padding={5}>
              <Link href={href} label={`${label}, ${count}`} className="flex flex-col gap-1">
                <Text color="secondary">{label}</Text>
                <Text size="lg" className="text-2xl font-semibold">
                  {count}
                </Text>
              </Link>
            </Card>
          );
        })}
      </div>
      <Card padding={5}>
        <VStack gap={3} hAlign="stretch">
          <Heading level={2}>Access chain</Heading>
          <Text color="secondary">
            Providers supply identities and groups. The two assignment lists grant scopes.
          </Text>
          <ul className="flex flex-col gap-2">
            {accessChain.map(({ key, label, href, supplies, optional }) => {
              const count = access[key];
              const state = accessState(Boolean(optional), count);
              const detail = accessDetail(count);
              return (
                <li key={key}>
                  <Link
                    href={href}
                    label={`${label}, ${state}, ${detail}`}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-1"
                  >
                    <Text>{label}</Text>
                    <Text color="secondary" size="sm">
                      {supplies}
                    </Text>
                    <Text size="sm">{state}</Text>
                    <Text color="secondary" size="sm">
                      {detail}
                    </Text>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Text color="secondary">
            The group path is optional. An email assignment grants the same scopes to a person by
            address, so group providers and group assignments can wait.
          </Text>
        </VStack>
      </Card>
      <Card padding={5}>
        <VStack gap={3} hAlign="stretch">
          <Heading level={2}>Recent audit events</Heading>
          {events.length === 0 ? (
            <Text color="secondary">No audit events have been recorded yet.</Text>
          ) : (
            <ul className="flex flex-col gap-2">
              {events.map((event) => (
                <li key={event.id}>
                  <Link
                    href="/admin/audit"
                    label={auditEventRowName(event)}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-1"
                  >
                    <Text>{auditEventCopy(event.eventType).label}</Text>
                    <Text color="secondary" size="sm">
                      <code>{event.eventType}</code>
                    </Text>
                    <Text color="secondary" size="sm">
                      {event.actorEmail ?? event.actorId}
                    </Text>
                    <Text color="secondary" size="sm">
                      {event.outcome}
                    </Text>
                    <time dateTime={event.occurredAt}>
                      <Text color="secondary" size="sm">
                        {formatAuditTimestamp(event.occurredAt)}
                      </Text>
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/admin/audit" className="underline">
            View all audit events
          </Link>
        </VStack>
      </Card>
    </VStack>
  );
}
