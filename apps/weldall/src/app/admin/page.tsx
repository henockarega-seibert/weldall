import type { Metadata } from "next";
import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { db } from "@weldall/db";
import { loginProviderStatus } from "@/app/_components/status-badge-state";
import { auditEventCopy, auditEventRowName, formatAuditTimestamp } from "@/lib/audit-event-labels";
import { listResources, listUsers } from "@/server/admin/service";
import { listAuditEvents, type AuditEventRecord } from "@/server/audit/service";
import { listConnections } from "@/server/connectors/core/connections";
import { listMachineClients } from "@/server/machines/service";
import { FIXTURE_REASON, FixtureBadge, isFixtureEmail } from "./fixture-badge";

export const metadata: Metadata = { title: "Overview" };

/** listConnections() reads at most 200 rows, so a full page means "at least this many". */
const CONNECTION_LIST_LIMIT = 200;

/** The overview shows the newest events and applies no date filter, so the copy says that window. */
const RECENT_EVENT_COUNT = 5;

/** One sentence that defines the acronym the ID-JAG row labels lead with. */
const ID_JAG_DEFINITION =
  "An ID-JAG is the short-lived signed grant Weldall gives a desktop client so it can obtain access to one downstream service, and one row means one client received one.";

type VolumeCounts = {
  users: number;
  resources: number;
  machineClients: number;
  connections: number;
};

const countLinks: Array<{ key: keyof VolumeCounts; label: string; href: string }> = [
  { key: "users", label: "Users", href: "/admin/users" },
  { key: "resources", label: "Resources", href: "/admin/resources" },
  { key: "machineClients", label: "Machine clients", href: "/admin/machines" },
  { key: "connections", label: "Connections", href: "/admin/connections" },
];

function countLabel(key: keyof VolumeCounts, count: number): string {
  return key === "connections" && count >= CONNECTION_LIST_LIMIT ? `${count}+` : String(count);
}

/**
 * What one access chain step can do, stated as the word and the detail the chain shows, plus the
 * fixture rows behind a test state so the page can name the provider it warns about.
 */
type ChainState = { state: string; detail: string; test: boolean; fixtures?: readonly string[] };

/** A step whose own read failed says so, instead of taking the page and the other steps down. */
const FAILED_STEP: ChainState = { state: "Failed", detail: "could not be read", test: false };

/** A chain step paired with the state its own read returned, so one array feeds verdict and list. */
type ChainEntry = { id: string; label: string; href: string; supplies: string; status: ChainState };

/**
 * The audit log filters a row back to itself: its event type, plus the object it names or, for an
 * event that names no object, the actor. The overview shows the newest rows, so page one holds it.
 */
function auditEventFilterHref(event: AuditEventRecord): string {
  const params = new URLSearchParams({ eventType: event.eventType });
  if (event.subjectLabel) params.set("subject", event.subjectLabel);
  else if (event.actorEmail) params.set("email", event.actorEmail);
  return `/admin/audit?${params.toString()}`;
}

/**
 * The filter link is named by the value it filters to, so two rows in one card never read alike.
 * It reads the same three fields auditEventFilterHref writes.
 */
function auditEventFilterName(event: AuditEventRecord): string {
  if (event.subjectLabel) return `Filtered log: ${event.subjectLabel}`;
  if (event.actorEmail) return `Filtered log: events by ${event.actorEmail}`;
  return `Filtered log: ${auditEventCopy(event.eventType).label} events`;
}

/**
 * A login provider signs people in only while it is switched on and holds a client secret, so the
 * step counts the providers that can serve a sign-in rather than the rows that exist. A development
 * fixture is marked as test data for the same reason /admin/users marks its fixture rows.
 */
async function readLoginProviders(): Promise<ChainState> {
  const rows = await db.loginProvider.findMany({
    select: {
      name: true,
      enabled: true,
      encryptedClientSecret: true,
      validatedAt: true,
      issuer: true,
      allowedEmailDomains: true,
    },
  });
  const fixtureRows = rows.filter(
    (row) =>
      loginProviderStatus({
        enabled: row.enabled,
        hasClientSecret: row.encryptedClientSecret !== null,
        issuer: row.issuer,
        allowedEmailDomains: row.allowedEmailDomains,
      }).state === "test",
  );
  const fixtures = fixtureRows.length;
  // The same three conditions the sign-in route applies: without all of them a provider cannot
  // serve a sign-in, so a row that exists is not yet a row that works.
  const ready = rows.filter(
    (row) => row.enabled && row.encryptedClientSecret !== null && row.validatedAt !== null,
  ).length;
  const production = ready - fixtures;
  if (production > 0) return { state: "Done", detail: `${production} configured`, test: false };
  if (fixtures > 0)
    return {
      state: "Test",
      detail: `${fixtures} ${fixtures === 1 ? "fixture" : "fixtures"} configured`,
      test: true,
      // Named the way the login providers page names them, so both pages warn about the same row.
      fixtures: fixtureRows.map((row) => (row.name ? `${row.name} (${row.issuer})` : row.issuer)),
    };
  if (rows.length > 0)
    return {
      state: "Needs action",
      detail: `${rows.length} configured, none ready to sign in`,
      test: false,
    };
  return { state: "Needs action", detail: "none configured", test: false };
}

/** A switched-off group provider supplies no groups, so only the switched-on ones count. */
async function readGroupProviders(): Promise<ChainState> {
  const rows = await db.groupProvider.findMany({ select: { enabled: true } });
  const enabled = rows.filter((row) => row.enabled).length;
  if (enabled > 0) return { state: "Done", detail: `${enabled} configured`, test: false };
  if (rows.length > 0)
    return {
      state: "Needs action",
      detail: `${rows.length} configured, none switched on`,
      test: false,
    };
  return { state: "Optional", detail: "none configured", test: false };
}

/** A group assignment grants scopes only while the provider it belongs to is switched on. */
async function readGroupAssignments(): Promise<ChainState> {
  const rows = await db.groupScopeAssignment.findMany({
    select: { provider: { select: { enabled: true } } },
  });
  const granting = rows.filter((row) => row.provider.enabled).length;
  if (granting > 0) return { state: "Done", detail: `${granting} configured`, test: false };
  if (rows.length > 0)
    return {
      state: "Needs action",
      detail: `${rows.length} configured, provider switched off`,
      test: false,
    };
  return { state: "Optional", detail: "none configured", test: false };
}

/**
 * The scope assignment list shows only addresses that hold a grant, so this reads the same rows and
 * only the address: the chain needs to say whether any of them can belong to a real person.
 */
async function readScopeAssignments(): Promise<ChainState> {
  const rows = await db.emailScopeAssignment.findMany({
    where: { grants: { some: {} } },
    select: { normalizedEmail: true },
  });
  const real = rows.filter((row) => !isFixtureEmail(row.normalizedEmail)).length;
  if (real > 0) return { state: "Done", detail: `${real} configured`, test: false };
  if (rows.length > 0)
    return {
      state: "Test",
      detail: `${rows.length} ${rows.length === 1 ? "fixture address" : "fixture addresses"}`,
      test: true,
    };
  return { state: "Needs action", detail: "none configured", test: false };
}

const accessChain: Array<{
  id: string;
  label: string;
  href: string;
  supplies: string;
  read: () => Promise<ChainState>;
}> = [
  {
    id: "login-providers",
    label: "Login providers",
    href: "/admin/login-providers",
    supplies: "who signs in",
    read: readLoginProviders,
  },
  {
    id: "group-providers",
    label: "Group providers",
    href: "/admin/group-providers",
    supplies: "which groups exist",
    read: readGroupProviders,
  },
  {
    id: "group-assignments",
    label: "Group assignments",
    href: "/admin/group-assignments",
    supplies: "which scopes a group holds",
    read: readGroupAssignments,
  },
  {
    id: "scope-assignments",
    label: "Scope assignments",
    href: "/admin/assignments",
    supplies: "which scopes a person holds",
    read: readScopeAssignments,
  },
];

/** Joins labels the way a sentence reads them: "a", "a and b", "a, b and c". */
function nameList(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The verdict, computed from the same entries the list below prints. Written by hand it drifted
 * once: it read "No setup step is outstanding." directly above steps reading "none configured"
 * and "test data", so it now names every step the chain does not read as done.
 */
function readinessSentence(entries: readonly ChainEntry[]): string {
  const failed = entries.filter((entry) => entry.status.state === "Failed");
  const missing = entries.filter((entry) => entry.status.state === "Needs action");
  // A step that is neither done nor failed is named with the detail the list prints for it.
  const named = entries
    .filter((entry) => entry.status.state === "Test" || entry.status.state === "Optional")
    .map((entry) => `${entry.label}: ${entry.status.detail}`)
    .join("; ");
  const withNamed = (verdict: string) => (named ? `${verdict} ${named}.` : verdict);

  if (failed.length > 0)
    return withNamed(
      `This overview cannot say whether setup is finished, because ${nameList(
        failed.map((entry) => entry.label),
      )} could not be read.`,
    );
  if (missing.length > 0)
    return withNamed(
      `Setup is not finished: ${nameList(missing.map((entry) => entry.label))} ${
        missing.length === 1 ? "needs" : "need"
      } action.`,
    );
  return withNamed("No setup step is outstanding.");
}

export default async function AdminIndex() {
  const [users, resources, machineClients, connections, audit] = await Promise.all([
    listUsers({ page: 1, pageSize: 1 }),
    listResources({ page: 1, pageSize: 1 }),
    listMachineClients(),
    listConnections(),
    listAuditEvents({ page: 1, pageSize: RECENT_EVENT_COUNT, sort: "occurredAt.desc" }),
  ]);
  const counts: VolumeCounts = {
    users: users.total,
    resources: resources.total,
    machineClients: machineClients.length,
    connections: connections.length,
  };
  const chainStates = await Promise.allSettled(accessChain.map((step) => step.read()));
  // One array feeds the verdict and the list under it, so the sentence cannot describe a chain the
  // reader is not looking at.
  const entries: ChainEntry[] = accessChain.map(({ id, label, href, supplies }, index) => {
    const settled = chainStates[index];
    return {
      id,
      label,
      href,
      supplies,
      status: settled?.status === "fulfilled" ? settled.value : FAILED_STEP,
    };
  });
  const events = audit.items.slice(0, RECENT_EVENT_COUNT);
  const showsIdJag = events.some((event) => event.eventType.startsWith("id_jag."));
  const fixtureProviders =
    entries.find((entry) => entry.id === "login-providers")?.status.fixtures ?? [];
  return (
    <VStack gap={6} hAlign="stretch">
      <VStack gap={1} hAlign="stretch">
        <Heading level={1}>Overview</Heading>
        <Text color="secondary">
          What this Weldall installation holds and what changed recently.
        </Text>
        {/* /setup sends a finished installation here, so this is where that address learns what the
            chain still holds: a step that needs action, a fixture standing in for production data,
            or an optional step nobody has taken. */}
        <Text color="secondary">{readinessSentence(entries)}</Text>
      </VStack>
      {fixtureProviders.length > 0 ? (
        <Banner
          container="card"
          description={`${fixtureProviders.join(", ")} ${
            fixtureProviders.length === 1 ? "is a development fixture" : "are development fixtures"
          }, not a production identity provider. Replace it with your own provider before a production deployment.`}
          status="warning"
          title="This deployment signs in through a test provider"
        />
      ) : null}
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
            Providers supply identities and groups. Group assignments grant scopes to a directory
            group, and scope assignments grant them to a person.
          </Text>
          <Text color="secondary">
            A scope is a named permission, such as weldall:administer, that a person or a machine
            client must hold before Weldall allows the action it names.
          </Text>
          <Text color="secondary">
            weldall:administer opens this whole administration area: resources, scopes, both
            assignment lists, group providers and client policies. It also opens users, machine
            clients and login providers, the skill registry, shared agents and apps, connectors and
            connections, the CLI settings and the audit log. It does not open Statistics, which needs
            weldall:statistics; that scope opens <Link href="/statistics">Statistics</Link>.
          </Text>
          <ul className="flex flex-col gap-2">
            {entries.map(({ id, label, href, supplies, status }) => {
              const { state, detail, test } = status;
              return (
                <li key={id}>
                  <Link
                    href={href}
                    label={`${label}, ${state}, ${detail}${test ? `, ${FIXTURE_REASON}` : ""}`}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-1"
                  >
                    <Text>{label}</Text>
                    <Text color="secondary" size="sm">
                      {supplies}
                    </Text>
                    {test ? <FixtureBadge /> : <Text size="sm">{state}</Text>}
                    <Text color="secondary" size="sm">
                      {detail}
                    </Text>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Text color="secondary">
            The group path is optional. It is the one to take when the team already has directory
            groups: a group provider has to exist first, because it reads them, and a group
            assignment then gives one of those groups its scopes. Weldall reads groups from
            Microsoft Entra ID through an app registration with the directory (tenant) ID, the
            application (client) ID and its client secret. An email assignment grants the same
            scopes to a person by address, so you can grant access without a directory group.
          </Text>
        </VStack>
      </Card>
      <Card padding={5}>
        <VStack gap={3} hAlign="stretch">
          <Heading level={2}>
            <Link href="/admin/audit#audit-coverage-title" className="underline">
              Recent audit events
            </Link>
          </Heading>
          <Text color="secondary">
            The newest five events, with no date limit. Each link opens the log filtered to that
            row's event type and the object or actor it names.
          </Text>
          {showsIdJag ? <Text color="secondary">{ID_JAG_DEFINITION}</Text> : null}
          {events.length === 0 ? (
            <Text color="secondary">No audit events have been recorded yet.</Text>
          ) : (
            <ul className="flex flex-col gap-2">
              {events.map((event) => (
                <li key={event.id}>
                  <Link
                    href="/admin/audit"
                    label={auditEventRowName(event)}
                    className="inline-flex flex-wrap items-baseline gap-x-3 gap-y-1"
                  >
                    <Text>{auditEventCopy(event.eventType).label}</Text>
                    <Text color="secondary" size="sm">
                      <code>{event.eventType}</code>
                    </Text>
                    {event.subjectLabel && event.subjectLabel !== event.actorEmail ? (
                      <Text size="sm">{event.subjectLabel}</Text>
                    ) : null}
                    <Text color="secondary" size="sm">
                      by <span>{event.actorEmail ?? event.actorId}</span>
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
                  <Link href={auditEventFilterHref(event)} className="ml-3 underline">
                    <Text color="secondary" size="sm">
                      {auditEventFilterName(event)}
                    </Text>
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
