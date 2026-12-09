"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { TableBody, TableCell, TableContext, TableRow } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useQuery } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { ManagementBadge } from "@/components/admin/management-badge";
import type { MachineClientDto } from "@/server/machines/service";
import { useTRPC } from "@/trpc/react";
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

/**
 * Client IDs the development seed writes machine token events for
 * (packages/db/prisma/seed.dev-users.ts, MACHINE_USAGE). Only the first also has an inventory row.
 */
export const developmentSeedMachineClientIds = [
  "dev-expenses-reader",
  "dev-invoice-sync",
  "dev-report-builder",
] as const;

/** Audit-log clients the inventory does not hold, split into development seed and unknown. */
export function reconcileMachineAudit(
  inventoryClientIds: Iterable<string>,
  auditClientIds: Iterable<string>,
): { seed: string[]; unknown: string[] } {
  const inventory = new Set(inventoryClientIds);
  const seeded = new Set<string>(developmentSeedMachineClientIds);
  const seed = new Set<string>();
  const unknown = new Set<string>();
  for (const clientId of auditClientIds) {
    if (inventory.has(clientId)) continue;
    (seeded.has(clientId) ? seed : unknown).add(clientId);
  }
  return { seed: [...seed].sort(), unknown: [...unknown].sort() };
}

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
        cell: ({ getValue }) => (
          <Badge
            label={getValue<boolean>() ? "Enabled" : "Deactivated"}
            variant={getValue<boolean>() ? "success" : "purple"}
          />
        ),
      },
      {
        id: "keys",
        header: "Active keys",
        size: 180,
        minSize: 130,
        maxSize: 240,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.keys.filter((key) => !key.revokedAt).length.toLocaleString()}
          </span>
        ),
      },
      {
        id: "resources",
        header: "Resources",
        size: 190,
        minSize: 130,
        maxSize: 260,
        cell: ({ row }) => {
          const count = row.original.access.resources.length;
          return (
            <a className="underline tabular-nums" href={machineAccessHref(row.original)}>
              {`${count.toLocaleString()} ${count === 1 ? "resource" : "resources"}`}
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
          const count = row.original.access.scopeIds.length;
          return (
            <a className="underline tabular-nums" href={machineAccessHref(row.original)}>
              {`${count.toLocaleString()} ${count === 1 ? "scope" : "scopes"}`}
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

export function machineResultCountText(total: number, hasFilters: boolean) {
  const noun = total === 1 ? "machine client" : "machine clients";
  if (!hasFilters) return `${total} ${noun} in total.`;
  return `${total} ${noun} ${total === 1 ? "matches" : "match"} this search.`;
}
