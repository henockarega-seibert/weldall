"use client";

import { useMemo } from "react";
import type { ColumnDef, SortingState, Updater } from "@tanstack/react-table";
import { useRouter } from "next/navigation";
import { Card } from "@astryxdesign/core/Card";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { Pagination } from "@astryxdesign/core/Pagination";
import { TableBody, TableCell, TableContext, TableRow } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useQuery } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { ManagementBadge } from "@/components/admin/management-badge";
import { authClient } from "@/lib/auth-client";
import type { ResourceDto } from "@/server/admin/service";
import { useTRPC } from "@/trpc/react";
import { HerocrumbsActions } from "../../_components/herocrumbs";
import { GrantScopeLink } from "../../_components/request-access";
import { ScopeKey } from "../../_components/scope-key";
import { ColumnLegend, type ColumnLegendEntry } from "../connections/connections-table";
import {
  isInteractiveTableTarget,
  OverflowFade,
  ResizableTable,
  ResizableTableHeader,
  tableResultCountText,
  TableRowAction,
} from "../resizable-table";
import { createSortingParser, resolveUpdater } from "../table-state";
import { StatusBadge } from "../status-badge";

const PAGE_SIZE = 200;
const sortingParser = createSortingParser(new Set(["name"]), [{ id: "name", desc: false }]);
const emptyResources: ResourceDto[] = [];
type CatalogState = NonNullable<ResourceDto["catalogStatus"]>["state"];
const discoveryStatuses = {
  fresh: { icon: "success", color: "success", label: "Fresh" },
  stale: { icon: "warning", color: "warning", label: "Stale" },
  failed: { icon: "error", color: "error", label: "Failed" },
  expired: { icon: "error", color: "error", label: "Expired" },
  pending: { icon: "info", color: "accent", label: "Pending" },
} as const;

/** One sentence per column, in the order the columns print. */
const resourcesColumnLegend: readonly ColumnLegendEntry[] = [
  ["Name", "names the resource and says who manages it; the name opens the resource."],
  [
    "ID",
    "is the key Weldall uses for the resource wherever a skill, a scope or a URL refers to it.",
  ],
  ["Resource identifier", "is the value the downstream service publishes as its own identity."],
  ["Status", "says whether Weldall offers the resource, and why not when it is off."],
  [
    "Scopes",
    "names the scopes the resource publishes, each with what it allows and whether you hold it.",
  ],
  [
    "Skill discovery",
    "says whether Weldall reads the resource's skills: Fresh, Stale, Failed, Expired or Pending, followed by how many skills the last read found, and Off when this side is switched off.",
  ],
  [
    "Agent discovery",
    "reads the same way for the resource's agents, which are read with the skills but fail on their own.",
  ],
  [
    "App discovery",
    "reads the same way for the resource's apps, which are read with the skills but fail on their own.",
  ],
];

/**
 * A discovery side has its own switch, so a switched-off side reads "Off" with its cause rather
 * than borrowing the row's "Disabled": one word, one meaning.
 */
function DiscoveryStatus({
  enabled,
  state,
  count,
}: {
  enabled: boolean;
  state: CatalogState;
  count: number;
}) {
  if (!enabled || state === "disabled") {
    return <StatusBadge cause="discovery-off" state="disabled" />;
  }
  const status = discoveryStatuses[state];
  return (
    <HStack gap={2} vAlign="center">
      <Text type="body">
        {status.label} ({count})
      </Text>
      <Icon icon={status.icon} color={status.color} size="sm" />
    </HStack>
  );
}

export function ResourcesTable() {
  const router = useRouter();
  const trpc = useTRPC();
  const [{ q, page, sort: sorting }, setTableQuery] = useQueryStates(
    {
      q: parseAsString.withDefault(""),
      page: parseAsInteger.withDefault(1),
      sort: sortingParser,
    },
    { history: "replace", shallow: true },
  );
  const resourcesQuery = useQuery(
    trpc.admin.resources.list.queryOptions({
      page,
      pageSize: PAGE_SIZE,
      q,
      sort: sortingToResourceSort(sorting),
    }),
  );
  const resources = resourcesQuery.data?.items ?? emptyResources;
  const status = resourcesQuery.isPending
    ? "Loading resources…"
    : resourcesQuery.error
      ? "Resources could not be loaded."
      : tableResultCountText(resourcesQuery.data?.total ?? 0, Boolean(q), {
          one: "resource",
          many: "resources",
        });
  const columns = useMemo<ColumnDef<ResourceDto>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Name",
        size: 340,
        minSize: 140,
        maxSize: 360,
        cell: ({ row, getValue }) => {
          const name = getValue<string>();
          return (
            <OverflowFade title={name}>
              <div className="flex w-max items-center gap-2 whitespace-nowrap">
                <span>{name}</span>
                <ManagementBadge management={row.original.management} />
              </div>
            </OverflowFade>
          );
        },
      },
      {
        accessorKey: "key",
        header: "ID",
        size: 240,
        minSize: 110,
        maxSize: 300,
        enableSorting: false,
        cell: ({ getValue }) => {
          const id = getValue<string>();
          return (
            <OverflowFade title={id}>
              <code className="whitespace-nowrap text-sm">{id}</code>
            </OverflowFade>
          );
        },
      },
      {
        accessorKey: "resourceIdentifier",
        header: "Resource identifier",
        size: 440,
        minSize: 160,
        maxSize: 520,
        enableSorting: false,
        cell: ({ getValue }) => {
          const resourceIdentifier = getValue<string>();
          return (
            <OverflowFade title={resourceIdentifier}>
              <code className="whitespace-nowrap text-sm">{resourceIdentifier}</code>
            </OverflowFade>
          );
        },
      },
      {
        accessorKey: "enabled",
        header: "Status",
        size: 140,
        minSize: 100,
        maxSize: 160,
        enableSorting: false,
        cell: ({ getValue }) =>
          getValue<boolean>() ? (
            <StatusBadge state="enabled" />
          ) : (
            <StatusBadge cause="switched-off" state="disabled" />
          ),
      },
      {
        // The row answers "which of these can I reach" by naming each key, not by one word.
        id: "scopes",
        header: "Scopes",
        size: 420,
        minSize: 220,
        maxSize: 560,
        enableSorting: false,
        cell: ({ row }) => <ResourceScopes resource={row.original} />,
      },
      {
        accessorKey: "skillDiscoveryEnabled",
        header: "Skill discovery",
        size: 240,
        minSize: 140,
        maxSize: 240,
        enableSorting: false,
        cell: ({ row, getValue }) => (
          <DiscoveryStatus
            count={row.original.catalogStatus?.skillCount ?? 0}
            enabled={getValue<boolean>()}
            state={row.original.catalogStatus?.state ?? "pending"}
          />
        ),
      },
      {
        // The agent side is read with the skills but fails on its own, so it has its own state.
        accessorKey: "agentDiscoveryEnabled",
        header: "Agent discovery",
        size: 240,
        minSize: 140,
        maxSize: 240,
        enableSorting: false,
        cell: ({ row, getValue }) => (
          <DiscoveryStatus
            count={row.original.catalogStatus?.agentCount ?? 0}
            enabled={getValue<boolean>()}
            state={row.original.catalogStatus?.agents?.state ?? "pending"}
          />
        ),
      },
      {
        // Read with the skills and agents, but fails on its own like the agent side.
        accessorKey: "appDiscoveryEnabled",
        header: "App discovery",
        size: 240,
        minSize: 140,
        maxSize: 240,
        enableSorting: false,
        cell: ({ row, getValue }) => (
          <DiscoveryStatus
            count={row.original.catalogStatus?.appCount ?? 0}
            enabled={getValue<boolean>()}
            state={row.original.catalogStatus?.apps?.state ?? "pending"}
          />
        ),
      },
    ],
    [],
  );
  const table = useReactTable({
    data: resources,
    columns,
    state: { sorting },
    manualSorting: true,
    columnResizeMode: "onChange",
    onSortingChange: (updater: Updater<SortingState>) => {
      void setTableQuery({ sort: resolveUpdater(updater, sorting), page: 1 });
    },
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <>
      <HerocrumbsActions>
        <div className="admin-table-action-row">
          <TextInput
            hasClear
            isLabelHidden
            label="Find resources"
            onChange={(value) => void setTableQuery({ q: value || null, page: 1 })}
            placeholder="Find resources…"
            size="lg"
            startIcon="search"
            value={q}
            width={280}
          />
          <Button href="/admin/resources/new" label="Create resource" variant="primary" />
        </div>
      </HerocrumbsActions>
      {resourcesQuery.error ? (
        <Banner
          container="card"
          status="error"
          title="Could not load resources"
          description={resourcesQuery.error.message}
        />
      ) : null}
      <ColumnLegend entries={resourcesColumnLegend} />
      <div>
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
              name="Resources table"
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
                  const href = `/admin/resources/${row.original.id}`;
                  return (
                    <TableRow
                      key={row.id}
                      aria-label={`Open ${row.original.name}`}
                      data-clickable="true"
                      onClick={(event) => {
                        if (isInteractiveTableTarget(event.target, event.currentTarget)) return;
                        router.push(href);
                      }}
                    >
                      {row.getVisibleCells().map((cell, index) => (
                        <TableCell key={cell.id} style={{ width: cell.column.getSize() }}>
                          {index === 0 ? (
                            <TableRowAction href={href} label={`Open ${row.original.name}`}>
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
                {!resourcesQuery.isPending && table.getRowModel().rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">
                        {q ? "No resources match this search." : "No resources have been created."}
                      </Text>
                    </TableCell>
                  </TableRow>
                ) : null}
                {resourcesQuery.isPending ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">Loading resources…</Text>
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </ResizableTable>
          </Card>
        </TableContext.Provider>
        <div className="admin-table-footer">
          <Pagination
            label="Resource pages"
            onChange={(nextPage) => void setTableQuery({ page: nextPage })}
            page={page}
            pageSize={PAGE_SIZE}
            totalItems={resourcesQuery.data?.total ?? 0}
            variant="count"
          />
        </div>
      </div>
    </>
  );
}

function sortingToResourceSort(sorting: SortingState) {
  const first = sorting[0] ?? { id: "name", desc: false };
  return `${first.id}.${first.desc ? "desc" : "asc"}` as "name.asc" | "name.desc";
}

/**
 * The scopes one resource publishes, each with the sentence that says what it allows and whether
 * the signed-in administrator holds it, so the row answers "which of these can I reach" rather
 * than only whether the resource is reachable at all. The row owns this, so the table itself needs
 * no catalogue and the two shared reads are deduplicated by the query client.
 */
function ResourceScopes({ resource }: { resource: ResourceDto }) {
  const trpc = useTRPC();
  const session = authClient.useSession();
  const viewerId = session.data?.user.id;
  const viewerQuery = useQuery({
    ...trpc.admin.users.get.queryOptions({ id: viewerId ?? "" }),
    enabled: Boolean(viewerId),
  });
  const scopeOptionsQuery = useQuery(trpc.admin.scopes.options.queryOptions());
  const held = useMemo(
    () => new Set<string>((viewerQuery.data?.access.effectiveScopes ?? []).map(({ key }) => key)),
    [viewerQuery.data],
  );
  const descriptions = useMemo(
    () => new Map((scopeOptionsQuery.data ?? []).map(({ key, description }) => [key, description])),
    [scopeOptionsQuery.data],
  );

  if (resource.scopeKeys.length === 0) {
    return (
      <Text color="secondary" type="supporting">
        This resource publishes no scopes.
      </Text>
    );
  }
  // A row the reader can reach nothing through still says what it takes to reach it, in the same
  // unit and the same words the scopes page uses for a grant.
  const missingScopes = resource.scopeKeys.filter((scopeKey) => !held.has(scopeKey));
  const isLocked = missingScopes.length === resource.scopeKeys.length;
  return (
    <div className="grid gap-2">
      {resource.scopeKeys.map((scopeKey) => (
        <ScopeKey
          description={descriptions.get(scopeKey) ?? ""}
          held={held.has(scopeKey)}
          key={scopeKey}
          resource={resource.name}
          scopeKey={scopeKey}
        />
      ))}
      {isLocked ? (
        <div className="grid gap-1">
          <Text color="secondary" type="supporting">
            {`You hold none of the scopes ${resource.name} publishes, so nothing here is open to you yet.`}
          </Text>
          <GrantScopeLink scopes={missingScopes} />
        </div>
      ) : null}
    </div>
  );
}
