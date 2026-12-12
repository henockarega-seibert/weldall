"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { Card } from "@astryxdesign/core/Card";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { TableBody, TableCell, TableContext, TableRow } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useQuery } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { ManagementBadge } from "@/components/admin/management-badge";
import { dateTimeAttribute, formatDateTime } from "@/lib/format-date";
import type { MachineClientDto } from "@/server/machines/service";
import { useTRPC } from "@/trpc/react";
import { ColumnLegend, type ColumnLegendEntry } from "../connections/connections-table";
import { FixtureBadge } from "../fixture-badge";
import { StatusBadge } from "../status-badge";
import { HerocrumbsActions } from "../../_components/herocrumbs";
import {
  isInteractiveTableTarget,
  OverflowFade,
  ResizableTable,
  ResizableTableHeader,
  TableRowAction,
} from "../resizable-table";

const emptyMachines: MachineClientDto[] = [];
const emptyAuditClientIds: readonly string[] = [];

import { developmentSeedMachineClientIds, reconcileMachineAudit } from "./machine-audit";

export { developmentSeedMachineClientIds, reconcileMachineAudit } from "./machine-audit";

export function MachinesTable({
  auditClientIds = emptyAuditClientIds,
}: {
  auditClientIds?: readonly string[];
}) {
  const router = useRouter();
  const trpc = useTRPC();
  const [search, setSearch] = useState("");
  const machinesQuery = useQuery(trpc.admin.machineClients.list.queryOptions());
  const machineData = machinesQuery.data ?? emptyMachines;
  // The inventory and the audit log must agree; a token issued for a client with no row here
  // cannot be revoked from this page.
  const reconciliation = reconcileMachineAudit(
    machineData.map((machine) => machine.clientId),
    auditClientIds,
  );
  const machines = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    if (!needle) return machineData;
    return machineData.filter(
      (machine) =>
        machine.name.toLocaleLowerCase().includes(needle) ||
        machine.clientId.toLocaleLowerCase().includes(needle),
    );
  }, [machineData, search]);
  // The marker repeats on every fixture row, so its meaning is stated once here instead.
  const hasFixtureRows = machines.some((machine) => isFixtureMachine(machine.clientId));
  const columns = useMemo<ColumnDef<MachineClientDto>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Name",
        size: 320,
        minSize: 180,
        maxSize: 520,
        cell: ({ row, getValue }) => {
          const name = getValue<string>();
          return (
            <OverflowFade title={name}>
              <div className="flex w-max flex-nowrap items-center gap-2 whitespace-nowrap">
                <span>{name}</span>
                <ManagementBadge management={row.original.management} />
                {isFixtureMachine(row.original.clientId) ? <FixtureBadge /> : null}
              </div>
            </OverflowFade>
          );
        },
      },
      {
        accessorKey: "clientId",
        header: "Client ID",
        size: 360,
        minSize: 220,
        maxSize: 620,
        cell: ({ getValue }) => {
          const clientId = getValue<string>();
          return (
            <OverflowFade title={clientId}>
              <code className="whitespace-nowrap text-sm">{clientId}</code>
            </OverflowFade>
          );
        },
      },
      {
        accessorKey: "enabled",
        header: "Status",
        size: 160,
        minSize: 120,
        maxSize: 220,
        cell: ({ row }) => <MachineStatus machine={row.original} />,
      },
      {
        accessorKey: "createdAt",
        header: "Created",
        size: 190,
        minSize: 140,
        maxSize: 260,
        cell: ({ row }) => <MachineMoment empty="Not recorded" value={row.original.createdAt} />,
      },
      {
        id: "createdBy",
        header: "Created by",
        size: 240,
        minSize: 150,
        maxSize: 360,
        cell: ({ row }) => {
          const createdBy = row.original.evidence?.createdBy;
          return createdBy ? (
            <OverflowFade title={createdBy}>
              <span className="whitespace-nowrap">{createdBy}</span>
            </OverflowFade>
          ) : (
            <Text color="secondary" type="supporting">
              Not recorded
            </Text>
          );
        },
      },
      {
        id: "lastTokenIssuedAt",
        header: "Last token issued",
        size: 190,
        minSize: 140,
        maxSize: 260,
        cell: ({ row }) => (
          <MachineMoment empty="Never" value={row.original.evidence?.lastTokenIssuedAt} />
        ),
      },
      {
        id: "keys",
        header: "Active keys",
        size: 180,
        minSize: 130,
        maxSize: 240,
        cell: ({ row }) => (
          <span className="tabular-nums">{activeKeyCount(row.original).toLocaleString()}</span>
        ),
      },
      {
        id: "resources",
        header: "Resources",
        size: 190,
        minSize: 130,
        maxSize: 260,
        cell: ({ row }) => {
          const names = row.original.access.resources.map((resource) => resource.name);
          return (
            <a className="underline" href={machineAccessHref(row.original)}>
              <span className="tabular-nums">{countedNoun(names.length, "resource")}</span>
              {nameSuffix(names)}
            </a>
          );
        },
      },
      {
        id: "scopes",
        header: "Scopes",
        size: 190,
        minSize: 130,
        maxSize: 260,
        cell: ({ row }) => {
          // The list endpoint can leave the keys out, and the count still comes from the ids.
          const names = row.original.access.scopeKeys ?? [];
          return (
            <a className="underline" href={machineScopesHref(row.original)}>
              <span className="tabular-nums">
                {countedNoun(row.original.access.scopeIds.length, "scope")}
              </span>
              {nameSuffix(names)}
            </a>
          );
        },
      },
    ],
    [],
  );
  const table = useReactTable({
    data: machines,
    columns,
    enableSorting: false,
    columnResizeMode: "onChange",
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <>
      <div aria-live="polite" className="min-h-[1.25rem]" role="status">
        <Text color="secondary" type="supporting">
          {machinesQuery.isPending
            ? "Loading machine clients…"
            : machinesQuery.error
              ? "Machine clients could not be loaded."
              : machineResultCountText(machines.length, Boolean(search.trim()))}
        </Text>
      </div>

      <HerocrumbsActions>
        <div className="admin-table-action-row">
          <TextInput
            hasClear
            isLabelHidden
            label="Find machines"
            onChange={setSearch}
            placeholder="Find machines…"
            size="lg"
            startIcon="search"
            value={search}
            width={280}
          />
          <Button href="/admin/machines/new" label="Register machine" variant="primary" />
        </div>
      </HerocrumbsActions>

      {machinesQuery.error ? (
        <Banner
          container="card"
          description={machinesQuery.error.message}
          status="error"
          title="Could not load machines"
        />
      ) : null}

      {reconciliation.unknown.length > 0 ? (
        <Banner
          container="card"
          description={`The audit log records machine tokens for ${reconciliation.unknown.join(
            ", ",
          )}, which the inventory does not hold, so they cannot be revoked from here.`}
          status="error"
          title="Tokens were issued for a client the inventory does not hold"
        />
      ) : null}

      {reconciliation.seed.length > 0 ? (
        <Banner
          container="card"
          description={`${reconciliation.seed.join(
            ", ",
          )} appear in the audit log without a machine client row because the development seed writes their token events for the usage statistics. A production deployment has neither the seed nor these events.`}
          status="warning"
          title="The development seed records tokens for clients outside the inventory"
        />
      ) : null}

      {hasFixtureRows ? (
        <div
          aria-label="Machine row marker legend"
          className="flex flex-wrap items-center gap-2"
          role="group"
        >
          <FixtureBadge />
          <Text color="secondary" type="supporting">
            Rows carrying this marker are fixture machine clients: the development stack seeds them,
            with the key and the grants a machine sign-in needs.
          </Text>
        </div>
      ) : null}

      <ColumnLegend entries={machineColumnLegend} summary=": machine clients" />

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
          <div className="w-full overflow-x-auto">
            <ResizableTable
              className="admin-resizable-table table-fixed border-collapse text-left"
              name="Machine clients"
              style={{ minWidth: "100%", width: table.getTotalSize() }}
            >
              <ResizableTableHeader table={table} />
              <TableBody>
                {table.getRowModel().rows.map((row) => {
                  const href = `/admin/machines/${row.original.id}`;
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
                {!machinesQuery.isPending && table.getRowModel().rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">
                        {search
                          ? "No machines match this search."
                          : "No machine clients are registered."}
                      </Text>
                    </TableCell>
                  </TableRow>
                ) : null}
                {machinesQuery.isPending ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">Loading machines…</Text>
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </ResizableTable>
          </div>
        </Card>
      </TableContext.Provider>
    </>
  );
}

function machineAccessHref(machine: MachineClientDto) {
  return `/admin/machines/${machine.id}#machine-access-title`;
}

function machineScopesHref(machine: MachineClientDto) {
  return `/admin/machines/${machine.id}#machine-scopes`;
}

/** "1 resource" and "2 scopes": the count says how many, the names after it say which. */
function countedNoun(count: number, noun: string) {
  return `${count.toLocaleString()} ${count === 1 ? noun : `${noun}s`}`;
}

/** The names after the count, or nothing when the row reaches none of them. */
function nameSuffix(names: readonly string[]) {
  return names.length ? ` (${names.join(", ")})` : "";
}

/** One entry per column, so a reader can read the table without guessing what a header means. */
const machineColumnLegend: readonly ColumnLegendEntry[] = [
  [
    "Name",
    "names the machine, beside the badge that says whether this deployment or an IaC source manages the record.",
  ],
  [
    "Client ID",
    "names the client_id the machine sends to the token endpoint. It is not the machine's identifier: a row opens the machine by the record identifier its address carries.",
  ],
  [
    "Status",
    "says whether the machine can sign in: Missing means it holds no unrevoked key, and Disabled means an administrator switched it off.",
  ],
  [
    "Created",
    "gives the instant the machine was registered, in the same format the audit log prints.",
  ],
  [
    "Created by",
    "names the administrator the creation event names, so a row says who to ask about the machine.",
  ],
  [
    "Last token issued",
    "gives the newest token the audit log issued for this machine; Never means it has not signed in since it was registered.",
  ],
  ["Active keys", "counts the keys that can still sign a token, so a revoked key is not counted."],
  ["Resources", "names the resources the machine may request a token for."],
  [
    "Scopes",
    "names the scopes the machine may request, and each one has to be supported by one of its resources.",
  ],
];

/**
 * A timestamp in the one format the admin prints, or the word the column uses when the log holds
 * none. The readable text and the `dateTime` attribute name the same instant.
 */
function MachineMoment({ value, empty }: { value: string | null | undefined; empty: string }) {
  if (!value)
    return (
      <Text color="secondary" type="supporting">
        {empty}
      </Text>
    );
  return <time dateTime={dateTimeAttribute(value)}>{formatDateTime(value)}</time>;
}

/** A revoked key stays listed but grants nothing, so only an unrevoked key can authenticate. */
function activeKeyCount(machine: MachineClientDto) {
  return machine.keys.filter((key) => !key.revokedAt).length;
}

/**
 * A client with no unrevoked key cannot sign in at all, so the row says that before it says whether
 * the switch is on. The words are the shared badge's, so "Missing" means the same here as in the
 * connections status column and the login providers credential column.
 */
function MachineStatus({ machine }: { machine: MachineClientDto }) {
  if (activeKeyCount(machine) === 0) return <StatusBadge state="missing" />;
  return <StatusBadge cause="switched-off" state={machine.enabled ? "enabled" : "disabled"} />;
}

/** True for the client the development seed registers, so a row for it is test data. */
function isFixtureMachine(clientId: string): boolean {
  return developmentSeedMachineClientIds.some((seedClientId) => seedClientId === clientId);
}

export function machineResultCountText(total: number, hasFilters: boolean) {
  const noun = total === 1 ? "machine client" : "machine clients";
  if (!hasFilters) return `${total} ${noun} in total.`;
  return `${total} ${noun} ${total === 1 ? "matches" : "match"} this search.`;
}
