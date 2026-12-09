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
import type { MachineClientDto } from "@/server/machines/service";
import { useTRPC } from "@/trpc/react";
import { FixtureBadge } from "../fixture-badge";
import { StatusBadge } from "../status-badge";
import { connectionBadge } from "../connections/connection-view";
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

/** A revoked key stays listed but grants nothing, so only an unrevoked key can authenticate. */
function activeKeyCount(machine: MachineClientDto) {
  return machine.keys.filter((key) => !key.revokedAt).length;
}

/** The connections legend's own words for a connection that has no stored credential. */
const missingCredentialLabel = connectionBadge({
  enabled: true,
  hasCredential: false,
  status: "READY",
}).label;

/**
 * A client with no unrevoked key cannot sign in at all, so the row says that before it says whether
 * the switch is on. The words are the connections legend's, so "Disabled" means one thing across
 * the admin instead of naming a missing credential and a switched-off row alike.
 */
function MachineStatus({ machine }: { machine: MachineClientDto }) {
  if (activeKeyCount(machine) === 0)
    return <StatusBadge label={missingCredentialLabel} state="missing" />;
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
