"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef, SortingState, Updater } from "@tanstack/react-table";
import { Card } from "@astryxdesign/core/Card";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Pagination } from "@astryxdesign/core/Pagination";
import { TableBody, TableCell, TableContext, TableRow } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useQuery } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { ManagementBadge } from "@/components/admin/management-badge";
import type { AssignmentDto } from "@/server/admin/service";
import { useTRPC } from "@/trpc/react";
import { FixtureBadge, isFixtureEmail } from "../fixture-badge";
import { HerocrumbsActions } from "../../_components/herocrumbs";
import {
  isInteractiveTableTarget,
  OverflowFade,
  ResizableTable,
  ResizableTableHeader,
  TableRowAction,
} from "../resizable-table";
import { createSortingParser, resolveUpdater } from "../table-state";
import { ScopeBadges } from "./scope-badges";

const PAGE_SIZE = 200;
const sortingParser = createSortingParser(new Set(["email", "updatedAt"]), [
  { id: "email", desc: false },
]);
const emptyAssignments: AssignmentDto[] = [];
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function AssignmentsTable() {
  const router = useRouter();
  const trpc = useTRPC();
  const [{ q, page, scope, sort: sorting }, setTableQuery] = useQueryStates(
    {
      q: parseAsString.withDefault(""),
      page: parseAsInteger.withDefault(1),
      sort: sortingParser,
      scope: parseAsString,
    },
    { history: "replace", shallow: true },
  );
  // The scope catalog is the whitelist for `?scope=`, so a key no deployment knows filters nothing.
  // Only asked for when the URL claims a filter, so the common path makes one request.
  const scopeOptionsQuery = useQuery({
    ...trpc.admin.scopes.options.queryOptions(),
    enabled: Boolean(scope),
  });
  const scopeKey = resolveScopeFilter(
    scope,
    scopeOptionsQuery.data?.map((option) => option.key) ?? [],
  );
  const assignmentsQuery = useQuery(
    trpc.admin.assignments.list.queryOptions({
      page: scopeKey ? 1 : page,
      pageSize: PAGE_SIZE,
      q,
      sort: sortingToAssignmentSort(sorting),
    }),
  );
  const loaded = assignmentsQuery.data?.items ?? emptyAssignments;
  // shortcut: the scope filter runs over the loaded page; move it into listAssignments once a
  // deployment holds more assignments than one page.
  const assignments = useMemo(() => filterAssignmentsByScope(loaded, scopeKey), [loaded, scopeKey]);
  const total = assignmentsQuery.data?.total ?? 0;

  const columns = useMemo<ColumnDef<AssignmentDto>[]>(
    () => [
      {
        accessorKey: "email",
        header: "Email",
        size: 480,
        minSize: 220,
        maxSize: 720,
        cell: ({ row, getValue }) => {
          const email = getValue<string>();
          return (
            <OverflowFade title={email}>
              <div className="flex w-max flex-nowrap items-center gap-2 whitespace-nowrap">
                <span>{email}</span>
                <ManagementBadge management={row.original.management} />
                {isFixtureEmail(email) ? <FixtureBadge /> : null}
              </div>
            </OverflowFade>
          );
        },
      },
      {
        accessorKey: "scopes",
        header: "Scopes",
        size: 620,
        minSize: 240,
        maxSize: 900,
        enableSorting: false,
        cell: ({ getValue }) => {
          const scopes = getValue<string[]>();
          return (
            <OverflowFade title={scopes.join(", ")}>
              <ScopeBadges scopes={scopes} />
            </OverflowFade>
          );
        },
      },
      {
        accessorKey: "updatedAt",
        header: "Updated",
        size: 300,
        minSize: 220,
        maxSize: 420,
        cell: ({ getValue }) => (
          <time className="whitespace-nowrap">
            {dateFormatter.format(new Date(getValue<string>()))}
          </time>
        ),
      },
    ],
    [],
  );

  const table = useReactTable({
    data: assignments,
    columns,
    state: { sorting },
    manualSorting: true,
    columnResizeMode: "onChange",
    onSortingChange: (updater: Updater<SortingState>) => {
      const next = resolveUpdater(updater, sorting);
      void setTableQuery({ sort: next, page: 1 });
    },
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <>
      <div aria-live="polite" className="min-h-[1.25rem]" role="status">
        <Text color="secondary" type="supporting">
          {assignmentsQuery.isPending
            ? "Loading scope assignments…"
            : assignmentsQuery.error
              ? "Scope assignments could not be loaded."
              : scopeKey
                ? assignmentScopeResultText(assignments.length, total, scopeKey)
                : assignmentResultCountText(total, Boolean(q))}
        </Text>
      </div>

      <HerocrumbsActions>
        <div className="admin-table-action-row">
          <TextInput
            hasClear
            isLabelHidden
            label="Find by email"
            onChange={(value) => void setTableQuery({ q: value || null, page: 1 })}
            placeholder="Find by email…"
            size="lg"
            startIcon="search"
            value={q}
            width={260}
          />
          {scopeKey ? (
            <>
              <Text color="secondary">
                Holding <code className="text-sm">{scopeKey}</code>
              </Text>
              <Button
                label="Clear scope filter"
                onClick={() => void setTableQuery({ scope: null, page: 1 })}
                size="sm"
                variant="secondary"
              />
            </>
          ) : null}
          <Button href="/admin/assignments/new" label="Create assignment" variant="primary" />
        </div>
      </HerocrumbsActions>

      {assignmentsQuery.error ? (
        <Banner
          container="card"
          status="error"
          title="Could not load assignments"
          description={assignmentsQuery.error.message}
        />
      ) : null}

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
            <div className="w-full overflow-x-auto">
              <ResizableTable
                className="admin-resizable-table table-fixed border-collapse text-left"
                name="Scope assignments"
                style={{ minWidth: "100%", width: table.getTotalSize() }}
              >
                <ResizableTableHeader table={table} />
                <TableBody>
                  {table.getRowModel().rows.map((row) => {
                    const href = `/admin/assignments/${row.original.id}`;
                    return (
                      <TableRow
                        key={row.id}
                        aria-label={`Edit ${row.original.email}`}
                        data-clickable="true"
                        onClick={(event) => {
                          if (isInteractiveTableTarget(event.target, event.currentTarget)) return;
                          router.push(href);
                        }}
                      >
                        {row.getVisibleCells().map((cell, index) => (
                          <TableCell key={cell.id} style={{ width: cell.column.getSize() }}>
                            {index === 0 ? (
                              <TableRowAction href={href} label={`Edit ${row.original.email}`}>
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
                  {!assignmentsQuery.isPending && table.getRowModel().rows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={columns.length}>
                        <Text color="secondary">
                          {scopeKey
                            ? `No scope assignments hold ${scopeKey}.`
                            : q
                              ? "No scope assignments match this search."
                              : "No scope assignments have been created."}
                        </Text>
                      </TableCell>
                    </TableRow>
                  ) : null}
                  {assignmentsQuery.isPending ? (
                    <TableRow>
                      <TableCell colSpan={columns.length}>
                        <Text color="secondary">Loading assignments…</Text>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </ResizableTable>
            </div>
          </Card>
        </TableContext.Provider>
        <div className="admin-table-footer">
          {/* A filtered list cannot page: the server pages by email, not by scope. */}
          {scopeKey ? null : (
            <Pagination
              label="Assignment pages"
              onChange={(nextPage) => void setTableQuery({ page: nextPage })}
              page={page}
              pageSize={PAGE_SIZE}
              totalItems={total}
              variant="count"
            />
          )}
        </div>
      </div>
    </>
  );
}

export function assignmentResultCountText(total: number, hasFilters: boolean) {
  const noun = total === 1 ? "scope assignment" : "scope assignments";
  if (!hasFilters) return `${total} ${noun} in total.`;
  return `${total} ${noun} ${total === 1 ? "matches" : "match"} this search.`;
}

/** Where /admin/scopes and /statistics send a reader to see who holds one scope. */
export function assignmentScopeHref(scopeKey: string) {
  // Scope keys match the server's `namespace:permission` charset, so the key needs no escaping.
  return `/admin/assignments?scope=${scopeKey}`;
}

/** `?scope=` is untrusted: keep it only when it names a scope that exists, else ignore it. */
export function resolveScopeFilter(
  value: string | null | undefined,
  knownScopeKeys: readonly string[],
): string | null {
  if (!value) return null;
  return knownScopeKeys.includes(value) ? value : null;
}

export function filterAssignmentsByScope(
  assignments: AssignmentDto[],
  scopeKey: string | null,
): AssignmentDto[] {
  return scopeKey
    ? assignments.filter((assignment) => assignment.scopes.includes(scopeKey))
    : assignments;
}

export function assignmentScopeResultText(shown: number, total: number, scopeKey: string) {
  const noun = total === 1 ? "scope assignment" : "scope assignments";
  return `${shown} of ${total} ${noun} ${total === 1 ? "holds" : "hold"} ${scopeKey}.`;
}

function sortingToAssignmentSort(sorting: SortingState) {
  const first = sorting[0] ?? { id: "email", desc: false };
  return `${first.id}.${first.desc ? "desc" : "asc"}` as
    "email.asc" | "email.desc" | "updatedAt.asc" | "updatedAt.desc";
}
