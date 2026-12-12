"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ManagementBadge } from "@/components/admin/management-badge";
import { useRouter } from "next/navigation";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import { Card } from "@astryxdesign/core/Card";
import { Badge, type BadgeVariant } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Selector } from "@astryxdesign/core/Selector";
import { TableBody, TableCell, TableContext, TableRow } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useQuery } from "@tanstack/react-query";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { parseAsString, useQueryStates } from "nuqs";
import { authClient } from "@/lib/auth-client";
import { dateTimeAttribute, formatDateTime } from "@/lib/format-date";
import { useTRPC } from "@/trpc/react";
import { HerocrumbsActions } from "../../_components/herocrumbs";
import {
  isInteractiveTableTarget,
  OverflowFade,
  ResizableTable,
  ResizableTableHeader,
  TableRowAction,
} from "../resizable-table";
import {
  connectionBadge,
  connectionStatuses,
  filterConnections,
  type ConnectionRow,
} from "./connection-view";

import { SharedConnectionForm } from "./shared-connection-form";
import { connectorAndConnection } from "@/lib/connector-vocabulary";

const emptyConnections: ConnectionRow[] = [];

/**
 * The one word each condition prints, shared with /admin/machines and /admin/login-providers:
 * "Enabled" for a working row, "Disabled" for a row an administrator or the owner switched off,
 * "Missing" for a row with no stored credential. The stored status values are untouched; only the
 * word a reader sees is mapped here. The provider's own states keep their own words.
 */
function connectionStatusBadge(row: Pick<ConnectionRow, "enabled" | "hasCredential" | "status">): {
  label: string;
  variant: BadgeVariant;
} {
  const badge = connectionBadge(row);
  if (!row.hasCredential) return { ...badge, label: "Missing" };
  // A switched-off row keeps "Disabled" whatever its provider status says.
  if (row.enabled && row.status === "READY") return { ...badge, label: "Enabled" };
  return badge;
}

/**
 * The filter sends the stored status value, and a row with no credential is filtered as DISABLED,
 * so that one option has to name both conditions it selects.
 */
const statusOptions = Object.keys(connectionStatuses).map((value) => ({
  value,
  label:
    value === "DISABLED"
      ? "Disabled or missing"
      : connectionStatusBadge({
          enabled: true,
          hasCredential: true,
          status: value as ConnectionRow["status"],
        }).label,
}));
type LegendEntry = readonly [{ label: string; variant: BadgeVariant }, string];

export type ColumnLegendEntry = readonly [column: string, meaning: string];

/**
 * The column legend every admin table carries: one heading, one place above the table, and one
 * sentence per column that starts with the column's own name. Exported so the connectors table
 * prints the same shape instead of a paragraph of its own.
 */
export function ColumnLegend({
  entries,
  summary,
  ariaLabel,
  isOpen = false,
  children,
}: {
  entries: readonly ColumnLegendEntry[];
  /** The clause after the shared heading; a page adds only what its own table adds. */
  summary?: string;
  /** The definition list's landmark name, for a page whose tests pin it. */
  ariaLabel?: string;
  /**
   * S21: a table whose meaning depends on the legend renders it open; every other table keeps the
   * same closed disclosure, so one component serves both and the shape never varies.
   */
  isOpen?: boolean;
  children?: ReactNode;
}) {
  return (
    <details className="admin-explainer-disclosure" open={isOpen}>
      <summary className="cursor-pointer text-sm">What the columns mean{summary}</summary>
      <dl aria-label={ariaLabel} className="m-0 flex flex-col gap-1 pt-2">
        {entries.map(([column, meaning]) => (
          <div key={column}>
            <dt className="inline font-semibold">{column}</dt>{" "}
            <dd className="m-0 inline">
              <Text color="secondary">{meaning}</Text>
            </dd>
          </div>
        ))}
        {children}
      </dl>
    </details>
  );
}
/** Explains every badge the status column can show; labels come from the same function as the cells. */
const statusLegend: readonly LegendEntry[] = [
  [
    connectionStatusBadge({ enabled: true, hasCredential: true, status: "READY" }),
    "The credential is stored and the provider has not asked for a reconnect.",
  ],
  [
    connectionStatusBadge({ enabled: true, hasCredential: false, status: "READY" }),
    "Missing credential: Weldall stores no credential for this connection.",
  ],
  [
    connectionStatusBadge({ enabled: false, hasCredential: true, status: "READY" }),
    "Turned off: an administrator or the owner switched this connection off.",
  ],
  [
    connectionStatusBadge({ enabled: true, hasCredential: true, status: "REFRESHING" }),
    "Weldall is renewing the provider token.",
  ],
  [
    connectionStatusBadge({ enabled: true, hasCredential: true, status: "RECONNECT_REQUIRED" }),
    "The provider rejected the credential, so the owner has to connect again.",
  ],
  [
    connectionStatusBadge({ enabled: true, hasCredential: true, status: "REVOCATION_PENDING" }),
    "Access is withdrawn and provider revocation is not confirmed yet.",
  ],
];
/**
 * The machine-only system scope described on /admin/scopes as "Use shared Weldall MCP connections".
 * Spelled out because a client component must not import the Prisma-backed package that defines it.
 */
const MCP_USE_SCOPE = "weldall:mcp";
/** Explains the two access types; the labels match the Type column and the access filter. */
const accessLegend: readonly LegendEntry[] = [
  [
    { label: "Personal", variant: "info" },
    "Personal: only the owner can use it from Weldall. The provider account it reaches can still be a mailbox or calendar that other people read outside Weldall.",
  ],
  [
    { label: "Shared", variant: "info" },
    `Shared: an administrator creates it with a stable identifier and names its credential manager, and anyone holding all of its Weldall use scopes can use it. From MCP the scope set that grants use is ${MCP_USE_SCOPE} plus those use scopes, and every shared row prints that set.`,
  ],
];
/** Stated once here and once on /admin/connectors; keep both pages in step. */
const storageModel =
  "Weldall encrypts every connection credential at rest and keeps the wrapping key outside the database: Local environment key wraps it with the deployment's WELDALL_CONNECTOR_KEK variable, OpenBao wraps it with one Transit key per connector, and Weldall rotates neither.";

// Defined in a server-safe module so the public /connectors page prints the same pair.
export { connectorAndConnection };

/** One sentence per column, in the order the columns print. */
const connectionColumnLegend: readonly ColumnLegendEntry[] = [
  [
    "Connection",
    "names the connection, and beside it the provider account a personal connection reaches or the identifier a shared one was created with.",
  ],
  [
    "Type",
    "names who may use the connection and who is responsible for it: Personal is a connection only its owner can use from Weldall, Shared is one anyone holding its Weldall use scopes can use, and a shared row also prints that scope set and the person responsible for it, not where its credential is stored.",
  ],
  ["Requested scopes", "names what Weldall asked the provider for."],
  [
    "Granted scopes",
    "names what the provider returned; a scope only one of the two scope columns carries is marked in the column that carries it.",
  ],
  ["Connector", "names the provider integration the connection belongs to."],
  [
    "Status",
    "names whether the connection works, is switched off, or needs reconnecting; a switched-off connector is marked beside it.",
  ],
  ["Last used", "names when Weldall last used the connection to reach the provider."],
];

/** R50: a filter is named after its field and the value it holds now, so the name alone says both. */
function filterName(field: string, value: string | null | undefined) {
  const current = value?.trim();
  return current ? `${field}: ${current}` : field;
}

/** Compact connection overview; inspection and destructive actions live on the detail page. */
export function ConnectionsTable() {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const trpc = useTRPC();
  const connectionsQuery = useQuery(trpc.admin.managed.connections.queryOptions());
  const data = connectionsQuery.data ?? emptyConnections;
  const [filters, setFilters] = useQueryStates(
    {
      search: parseAsString.withDefault(""),
      status: parseAsString.withDefault(""),
      connector: parseAsString.withDefault(""),
      access: parseAsString.withDefault(""),
    },
    { history: "replace", shallow: true },
  );
  const [sorting, setSorting] = useState<SortingState>([{ id: "name", desc: false }]);
  const connections = useMemo(() => filterConnections(data, filters), [data, filters]);
  // The reader's own identity resolves in the browser, so a row is attributed once it does.
  const viewerId = authClient.useSession().data?.user.id;
  // S21: the meaning of a non-ready status lives only in the legend, so the legend opens with the
  // table that prints one; a table whose every row reads Enabled keeps the disclosure closed.
  const legendIsOpen = connections.some((row) => connectionStatusBadge(row).label !== "Enabled");
  const connectorOptions = useMemo(
    () =>
      [...new Set(data.map((row) => row.connectorKey))]
        .sort()
        .map((value) => ({ value, label: value })),
    [data],
  );
  const hasFilters = Boolean(
    filters.search || filters.status || filters.connector || filters.access,
  );
  const accessFilterLabel =
    filters.access === "OWNER_ONLY" ? "Personal" : filters.access === "SCOPED" ? "Shared" : null;
  const statusFilterLabel =
    statusOptions.find((option) => option.value === filters.status)?.label ?? null;
  // The count keeps the two figures a reader needs: how many rows survived the filters and how many
  // the page was read with, because the filters only ever see the most recent page.
  const status = connectionsQuery.isPending
    ? "Loading connections…"
    : connectionsQuery.error
      ? "Connections could not be loaded."
      : `${connections.length} of ${data.length} connections shown. Filters apply to the 200 most recent connections.`;
  const columns = useMemo<ColumnDef<ConnectionRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Connection",
        size: 300,
        minSize: 180,
        maxSize: 440,
        cell: ({ row }) => {
          const detail = connectionDetail(row.original);
          return (
            <OverflowFade title={detail ? `${row.original.name} · ${detail}` : row.original.name}>
              <div className="flex w-max gap-2 whitespace-nowrap">
                <span>{row.original.name}</span>
                {row.original.management ? (
                  <ManagementBadge management={row.original.management} />
                ) : null}
                {detail ? <span className="text-secondary">{detail}</span> : null}
              </div>
            </OverflowFade>
          );
        },
      },
      {
        id: "accessMode",
        accessorFn: (row) => (row.accessMode === "SCOPED" ? "Shared" : "Personal"),
        header: "Type",
        size: 340,
        minSize: 240,
        maxSize: 520,
        cell: ({ row }) => <TypeCell row={row.original} />,
      },
      {
        id: "requested",
        accessorFn: (row) => connectionScopeLabels(row, "requested").join(", "),
        header: "Requested scopes",
        size: 260,
        minSize: 180,
        maxSize: 420,
        cell: ({ row }) => <ScopeCell row={row.original} side="requested" />,
      },
      {
        id: "granted",
        accessorFn: (row) => connectionScopeLabels(row, "granted").join(", "),
        header: "Granted scopes",
        size: 280,
        minSize: 180,
        maxSize: 460,
        cell: ({ row }) => <ScopeCell row={row.original} side="granted" />,
      },
      {
        accessorKey: "connectorKey",
        header: "Connector",
        size: 180,
        minSize: 140,
        maxSize: 280,
        cell: ({ getValue }) => (
          <OverflowFade title={getValue<string>()}>
            <code className="text-sm">{getValue<string>()}</code>
          </OverflowFade>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        size: 200,
        minSize: 160,
        maxSize: 270,
        cell: ({ row }) => {
          const badge = connectionStatusBadge(row.original);
          // S6: the action only repairs a personal connection its own owner created, so a row the
          // reader does not own names that owner instead of offering a control that cannot run.
          const ownsRow = !viewerId || row.original.ownerId === viewerId;
          return (
            <div className="flex flex-wrap items-center gap-1">
              <Badge {...badge} />
              {!row.original.connectorEnabled ? (
                <Badge label="Connector disabled" variant="warning" />
              ) : null}
              {/* Only the state whose badge says so offers the repair; every other state has none. */}
              {badge.label === "Reconnect required" && row.original.accessMode === "OWNER_ONLY" ? (
                ownsRow ? (
                  <ReconnectButton connectionId={row.original.id} />
                ) : (
                  <Text color="secondary" type="supporting">
                    Only {row.original.owner.name ?? row.original.owner.email} can reconnect this
                    connection.
                  </Text>
                )
              ) : null}
            </div>
          );
        },
      },
      {
        id: "lastUsedAt",
        accessorFn: (row) => (row.lastUsedAt ? new Date(row.lastUsedAt).getTime() : 0),
        header: "Last used",
        size: 210,
        minSize: 180,
        maxSize: 280,
        cell: ({ row }) =>
          row.original.lastUsedAt ? (
            <time
              className="whitespace-nowrap"
              dateTime={dateTimeAttribute(row.original.lastUsedAt)}
            >
              {formatDateTime(row.original.lastUsedAt)}
            </time>
          ) : (
            <Text color="secondary">Never</Text>
          ),
      },
    ],
    [viewerId],
  );
  const table = useReactTable({
    data: connections,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    columnResizeMode: "onChange",
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (adding) {
    return (
      <>
        <HerocrumbsActions>
          <Button
            label="Back to connections"
            variant="secondary"
            onClick={() => setAdding(false)}
          />
        </HerocrumbsActions>
        <SharedConnectionForm onSaved={() => setAdding(false)} />
      </>
    );
  }

  return (
    <>
      <HerocrumbsActions>
        <Button label="Add shared connection" onClick={() => setAdding(true)} />
        <div className="admin-table-action-row">
          <TextInput
            hasClear
            isLabelHidden
            label={filterName("Find connections", filters.search)}
            placeholder="Find connections…"
            startIcon="search"
            size="lg"
            width={280}
            value={filters.search}
            onChange={(search) => void setFilters({ search })}
          />
        </div>
      </HerocrumbsActions>
      <ColumnLegend
        entries={connectionColumnLegend}
        isOpen={legendIsOpen}
        /* The two words the Type column prints are defined in the line a reader sees without opening
           the disclosure; the longer explanations stay below it. */
        summary=": Personal is a connection only its owner can use from Weldall, and Shared is one anyone holding its Weldall use scopes can use."
      >
        <Text color="secondary">
          {connectorAndConnection} Each row is one connection, so a connector that several people
          connected appears on several rows.
        </Text>
        <Legend entries={statusLegend} label="Connection status legend" />
        <Legend entries={accessLegend} label="Connection type legend" />
        <Text color="secondary">{storageModel}</Text>
      </ColumnLegend>
      <div
        className="flex flex-wrap items-center gap-3"
        role="group"
        aria-label="Connection filters"
      >
        <Selector
          hasClear
          isLabelHidden
          label={filterName("Access", accessFilterLabel)}
          placeholder="All access types"
          width={220}
          value={filters.access || null}
          options={[
            { value: "OWNER_ONLY", label: "Personal" },
            { value: "SCOPED", label: "Shared" },
          ]}
          onChange={(access) => void setFilters({ access })}
        />
        <Selector
          hasClear
          isLabelHidden
          label={filterName("Status", statusFilterLabel)}
          placeholder="All statuses"
          width={220}
          value={filters.status || null}
          options={statusOptions}
          onChange={(status) => void setFilters({ status })}
        />
        <Selector
          hasClear
          isLabelHidden
          label={filterName("Connector", filters.connector)}
          placeholder="All connectors"
          width={240}
          value={filters.connector || null}
          options={connectorOptions}
          onChange={(connector) => void setFilters({ connector })}
        />
        {hasFilters ? (
          <Button
            label="Clear connection filters"
            variant="secondary"
            onClick={() =>
              void setFilters({ search: null, status: null, connector: null, access: null })
            }
          />
        ) : null}
      </div>
      {connectionsQuery.error ? (
        <Banner
          container="card"
          status="error"
          title="Could not load connections"
          description={connectionsQuery.error.message}
        />
      ) : null}
      <TableContext.Provider
        value={{
          density: "balanced",
          dividers: "grid",
          hasHover: false,
          isStriped: false,
          textOverflow: "wrap",
          verticalAlign: "middle",
        }}
      >
        <Card>
          <ResizableTable
            className="admin-resizable-table table-fixed border-collapse text-left"
            name="User connections table"
            status={
              <Text color="secondary" type="supporting">
                {status}
              </Text>
            }
            style={{ minWidth: "100%", width: table.getTotalSize() }}
          >
            <ResizableTableHeader table={table} />
            <TableBody>
              {table.getRowModel().rows.map((row) => {
                const href = `/admin/connections/${encodeURIComponent(row.original.id)}`;
                const label = connectionLinkLabel(row.original);
                return (
                  <TableRow
                    key={row.id}
                    aria-label={label}
                    data-clickable="true"
                    onClick={(event) => {
                      if (!isInteractiveTableTarget(event.target, event.currentTarget))
                        router.push(href);
                    }}
                  >
                    {row.getVisibleCells().map((cell, index) => (
                      <TableCell key={cell.id} style={{ width: cell.column.getSize() }}>
                        {index === 0 ? (
                          <TableRowAction href={href} label={label}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableRowAction>
                        ) : (
                          flexRender(cell.column.columnDef.cell, cell.getContext())
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
              {!connectionsQuery.isPending &&
              !connectionsQuery.error &&
              table.getRowModel().rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length}>
                    <Text color="secondary">
                      {hasFilters
                        ? "No connections match these filters."
                        : "No user connections have been created."}
                    </Text>
                  </TableCell>
                </TableRow>
              ) : null}
              {connectionsQuery.isPending ? (
                <TableRow>
                  <TableCell colSpan={columns.length}>
                    <Text color="secondary">Loading connections…</Text>
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </ResizableTable>
        </Card>
      </TableContext.Provider>
    </>
  );
}

/**
 * The call the row action makes: it hands the row to the browser-session action that already exists
 * and sends the reader to the provider's setup page. Exported so the test drives the same function
 * the button calls, including which id it passes and what happens to a sentence instead of a URL.
 *
 * The action is loaded on the click, not with the module: its own module pulls the auth stack, and
 * the admin list has no reason to pay for that on every render.
 */
export async function startReconnect(
  connectionId: string,
  assign: (setupUrl: string) => void,
): Promise<{ setupUrl: string } | { error: string }> {
  const { reconnectConnection } = await import("./reconnect-action");
  const result = await reconnectConnection(connectionId);
  if (!("error" in result)) assign(result.setupUrl);
  return result;
}

/** The one control that repairs a rejected credential; the API and its audit operation exist. */
function ReconnectButton({ connectionId }: { connectionId: string }) {
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function reconnect() {
    setIsReconnecting(true);
    setError(null);
    try {
      const result = await startReconnect(connectionId, (setupUrl) =>
        window.location.assign(setupUrl),
      );
      if ("error" in result) {
        setError(result.error);
        setIsReconnecting(false);
      }
    } catch {
      // A failed call sent nothing, so the reader can try again instead of seeing a stale spinner.
      setError("The connection could not be reconnected. Reload the page and try again.");
      setIsReconnecting(false);
    }
  }
  return (
    <>
      <Button
        type="button"
        label="Reconnect"
        size="sm"
        variant="secondary"
        isLoading={isReconnecting}
        isDisabled={isReconnecting}
        onClick={() => void reconnect()}
      />
      <span aria-live="polite" className="text-sm" role="status">
        {error}
      </span>
    </>
  );
}

/** Renders one labelled legend group; the badge comes from the same source as the table cell. */
function Legend({ label, entries }: { label: string; entries: readonly LegendEntry[] }) {
  return (
    <div aria-label={label} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="group">
      {entries.map(([badge, meaning]) => (
        <div className="flex flex-wrap items-center gap-2" key={badge.label}>
          <Badge {...badge} />
          <Text color="secondary" type="supporting">
            {meaning}
          </Text>
        </div>
      ))}
    </div>
  );
}

/** The provider's words for one side of the scope pair, so both columns are read the same way. */
function connectionScopeLabels(row: ConnectionRow, side: "requested" | "granted") {
  const labels = row.scopeLabels ?? {};
  return (side === "requested" ? (row.selectedScopes ?? []) : (row.grantedScopes ?? [])).map(
    (scope) => labels[scope] ?? scope,
  );
}

/** The two sets differ in both directions: what was asked for but not granted, and the reverse. */
function scopeDifference(row: ConnectionRow) {
  const requested = row.selectedScopes ?? [];
  const granted = row.grantedScopes ?? [];
  return {
    notGranted: requested.filter((scope) => !granted.includes(scope)),
    notRequested: granted.filter((scope) => !requested.includes(scope)),
  };
}

/** One scope column; a scope the other side does not carry is named, not left to be inferred. */
function ScopeCell({ row, side }: { row: ConnectionRow; side: "requested" | "granted" }) {
  const own = connectionScopeLabels(row, side);
  if (!own.length)
    return (
      <Text color="secondary">
        {side === "requested" ? "None requested" : "No scopes recorded"}
      </Text>
    );
  const difference = scopeDifference(row);
  const marked = (side === "requested" ? difference.notGranted : difference.notRequested).map(
    (scope) => (row.scopeLabels ?? {})[scope] ?? scope,
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <OverflowFade title={own.join(", ")}>{own.join(", ")}</OverflowFade>
      {marked.length ? (
        <Badge
          label={`${side === "requested" ? "Not granted" : "Granted, not requested"}: ${marked.join(", ")}`}
          variant="warning"
        />
      ) : null}
    </div>
  );
}

/** The scope set that grants use: the shared-connection scope plus the row's own Weldall use scopes. */
function connectionUseScopes(row: ConnectionRow) {
  if (row.accessMode === "OWNER_ONLY") return [];
  return [MCP_USE_SCOPE, ...(row.useScopes ?? [])];
}

/**
 * Type, audience, owner and use scopes answer one question, so they share one cell instead of three
 * columns that repeated each other: a personal row names its owner as the only person who can use
 * it, and a shared row names who may use it, the person responsible for it, and the scope set that
 * grants that use.
 */
function TypeCell({ row }: { row: ConnectionRow }) {
  const useScopes = connectionUseScopes(row);
  return (
    <div className="flex flex-col gap-1">
      <span>{row.accessMode === "SCOPED" ? "Shared" : "Personal"}</span>
      <Text color="secondary" type="supporting">
        {connectionAudience(row)}
      </Text>
      {row.accessMode === "SCOPED" ? (
        <>
          <Text color="secondary" type="supporting">
            Owner: {row.owner.name ?? row.owner.email}
          </Text>
          <OverflowFade title={useScopes.join(", ")}>
            <Text color="secondary" type="supporting">
              From MCP: <code className="text-sm">{useScopes.join(", ")}</code>
            </Text>
          </OverflowFade>
        </>
      ) : null}
    </div>
  );
}

/** Who the access policy lets use the connection, stated as a sentence rather than a label. */
function connectionAudience(row: ConnectionRow) {
  if (row.accessMode === "OWNER_ONLY")
    return `Only ${row.owner.name ?? row.owner.email} can use it.`;
  const useScopes = row.useScopes ?? [];
  return useScopes.length
    ? `Anyone holding ${useScopes.join(", ")} can use it.`
    : "Anyone holding all of its Weldall use scopes can use it.";
}

/** Second line of the Connection cell: the provider account for personal rows, the key for shared ones. */
function connectionDetail(row: ConnectionRow) {
  return row.accessMode === "OWNER_ONLY" ? row.accountName : row.key;
}

/** Link names repeat that detail so two connections cannot sound alike. */
function connectionLinkLabel(row: ConnectionRow) {
  const detail = connectionDetail(row);
  return detail ? `Open ${row.name} (${detail})` : `Open ${row.name}`;
}
