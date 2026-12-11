"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef, SortingState, Updater } from "@tanstack/react-table";
import { Card } from "@astryxdesign/core/Card";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Link } from "@astryxdesign/core/Link";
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
/** The router caps `scopes.list` at this page size, so one page is the whole catalogue or none. */
const SCOPE_CATALOGUE_PAGE_SIZE = 200;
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
  const scopeKey = resolveScopeFilter(scope);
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
        size: 400,
        minSize: 260,
        maxSize: 520,
        cell: ({ row, getValue }) => (
          <div className="flex flex-nowrap items-center gap-3 whitespace-nowrap">
            <time>{dateFormatter.format(new Date(getValue<string>()))}</time>
            <Link
              className="underline"
              href={assignmentAuditHref(row.original.email)}
              label={`Audit history for ${row.original.email}`}
            >
              <Text color="secondary" size="sm">
                Audit history
              </Text>
            </Link>
          </div>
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

  const scopeStatus = scopeKey ? (
    <>
      {assignmentScopeResultText(assignments.length, total, scopeKey)}
      <UnknownScopeNotice scopeKey={scopeKey} />
    </>
  ) : (
    assignmentResultCountText(total, Boolean(q))
  );

  return (
    <>
      <div aria-live="polite" className="min-h-[1.25rem]" role="status">
        <Text color="secondary" type="supporting">
          {assignmentsQuery.isPending
            ? "Loading scope assignments…"
            : assignmentsQuery.error
              ? "Scope assignments could not be loaded."
              : scopeStatus}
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
          <Button
            href="/admin/assignments/new"
            label="Create scope assignment"
            variant="primary"
          />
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
              label="Scope assignment pages"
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

/**
 * `?scope=` is untrusted, so a key the catalogue does not define is named as unknown here instead of
 * reading as a real scope that nobody holds. It mounts only for a filtered list, so the unfiltered
 * page makes no extra request.
 */
function UnknownScopeNotice({ scopeKey }: { scopeKey: string }) {
  const trpc = useTRPC();
  const catalogueQuery = useQuery(
    trpc.admin.scopes.list.queryOptions({ page: 1, pageSize: SCOPE_CATALOGUE_PAGE_SIZE }),
  );
  const catalogue = catalogueQuery.data;
  // shortcut: a deployment with more scopes than one page keeps the quoted-key wording, rather
  // than paging the whole catalogue for a status line. Raise the page size if that happens.
  const notice =
    catalogue && catalogue.items.length === catalogue.total
      ? unknownScopeNotice(
          scopeKey,
          catalogue.items.map((scope) => scope.key),
        )
      : null;
  if (!notice) return null;
  return (
    <>
      {" "}
      {notice.key} is not a scope in this deployment.
      {notice.nearest ? (
        <>
          {" "}
          The nearest key is{" "}
          <Link href={assignmentScopeHref(notice.nearest)} className="underline">
            {notice.nearest}
          </Link>
          {"."}
        </>
      ) : null}{" "}
      <Link href="/admin/scopes" className="underline">
        Admin scopes
      </Link>{" "}
      lists every key this deployment defines.
    </>
  );
}

/** How many edits still read as a typo; the CLI's "Did you mean" hint uses the same bound. */
const NEAREST_KEY_MAX_DISTANCE = 2;

/**
 * The notice for a `?scope=` key no scope defines: the key itself and, when one is close enough to
 * be a typo, the catalogue key nearest to it. Null when the key is defined or the catalogue cannot
 * answer, because an empty catalogue says nothing about the key.
 */
export function unknownScopeNotice(
  scopeKey: string | null,
  catalogue: readonly string[],
): { key: string; nearest: string | null } | null {
  if (!scopeKey || catalogue.includes(scopeKey)) return null;
  let nearest: string | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of catalogue) {
    const distance = editDistance(scopeKey, candidate);
    if (distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  if (nearest === null) return null;
  // A key further off is a different scope, not a typo of this one, so the notice names no
  // suggestion rather than sending the reader to a key they never meant.
  return {
    key: scopeKey,
    nearest: nearestDistance <= NEAREST_KEY_MAX_DISTANCE ? nearest : null,
  };
}

/** Levenshtein distance, one row at a time, so one key pair costs O(shorter key) memory. */
function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current[j] = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, substitution);
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

export function assignmentResultCountText(total: number, hasFilters: boolean) {
  const noun = total === 1 ? "scope assignment" : "scope assignments";
  if (!hasFilters) return `${total} ${noun} in total.`;
  return `${total} ${noun} ${total === 1 ? "matches" : "match"} this search.`;
}

/**
 * The audit log filtered by one address, so the grantor of an assignment's scopes is one click away
 * from the row that shows them. `actorEmail` is the filter field the audit page reads.
 */
export function assignmentAuditHref(email: string) {
  return `/admin/audit?actorEmail=${encodeURIComponent(email)}`;
}

/** Where /admin/scopes and /statistics send a reader to see who holds one scope. */
export function assignmentScopeHref(scopeKey: string) {
  // Scope keys match the server's `namespace:permission` charset, so the key needs no escaping.
  return `/admin/assignments?scope=${scopeKey}`;
}

/**
 * `?scope=` is untrusted, but it is never dropped: a key no scope defines filters to nothing, so the
 * page quotes the key back instead of silently widening to every assignment.
 */
export function resolveScopeFilter(value: string | null | undefined): string | null {
  return value?.trim() || null;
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
  // The relative clause agrees with the noun it follows, so the count reads for one and many.
  const noun = total === 1 ? "scope assignment" : "scope assignments";
  return `${shown} of ${total} ${noun} that ${total === 1 ? "holds" : "hold"} ${scopeKey}.`;
}

function sortingToAssignmentSort(sorting: SortingState) {
  const first = sorting[0] ?? { id: "email", desc: false };
  return `${first.id}.${first.desc ? "desc" : "asc"}` as
    "email.asc" | "email.desc" | "updatedAt.asc" | "updatedAt.desc";
}
