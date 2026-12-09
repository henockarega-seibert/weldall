import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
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

export function AdminOverview({
  counts,
  recentEvents,
}: {
  counts: AdminOverviewCounts;
  recentEvents: AuditEventDto[];
}) {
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
