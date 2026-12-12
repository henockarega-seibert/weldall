"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef, SortingState, Updater } from "@tanstack/react-table";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Pagination } from "@astryxdesign/core/Pagination";
import { TableBody, TableCell, TableContext, TableRow } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useQuery } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import type { UserDto } from "@/server/admin/service";
import { useTRPC } from "@/trpc/react";
import { formatTimestamp, timestampDateTime } from "../../_components/format-timestamp";
import { HerocrumbsActions } from "../../_components/herocrumbs";
import { ColumnLegend, type ColumnLegendEntry } from "../connections/connections-table";
import { assignmentAuditHref } from "../assignments/assignments-table";
import {
  isInteractiveTableTarget,
  OverflowFade,
  ResizableTable,
  ResizableTableHeader,
  tableResultCountText,
  TableRowAction,
} from "../resizable-table";
import { createSortingParser, resolveUpdater } from "../table-state";

const PAGE_SIZE = 200;
const sortingParser = createSortingParser(new Set(["name", "email", "createdAt"]), [
  { id: "createdAt", desc: true },
]);
/** Reserved documentation domain: the login fixture seeds its accounts under it, so a row under it is test data. */
const TEST_EMAIL_DOMAIN = "example.com";
const emptyUsers: UserDto[] = [];

const emailKey = (email: string) => email.trim().toLowerCase();
const isTestAccount = (email: string) => emailKey(email).endsWith(`@${TEST_EMAIL_DOMAIN}`);

/**
 * What each `weldall:` scope key means, so a key printed here carries the sentence /admin/scopes
 * prints for it. The registry lives in `@weldall/db`, which imports the database client and cannot
 * cross into this client component; `users-table.test.tsx` holds this copy to that registry.
 */
const SYSTEM_SCOPE_MEANINGS: Readonly<Record<string, string>> = {
  "weldall:administer": "Administer Weldall scopes and assignments.",
  "weldall:iac": "Plan and apply Weldall infrastructure configuration.",
  "weldall:login": "Authenticate and use the Weldall CLI with this server.",
  "weldall:mcp": "Use shared Weldall MCP connections.",
  "weldall:statistics": "View org-wide Weldall usage statistics.",
  "weldall:subject-scopes-check": "Check user scopes supported by an allowed downstream resource.",
};

/** The scopes one person's own email assignment grants, and the assignment behind them. */
type PersonAssignment = { id: string; scopes: string[] };

const usersColumnLegend: readonly ColumnLegendEntry[] = [
  ["Name", "names the person as the login provider reports them."],
  ["Email", "names the address a scope assignment grants scopes to."],
  [
    "Direct scopes (own email assignment)",
    "names what this person's own email scope assignment grants; the group assignments that add to it are listed on the person's page. A weldall: key carries the sentence /admin/scopes prints for it.",
  ],
  [
    "Identity",
    "says whether the address is confirmed, Verified or Unverified, and marks a fixture account with Test.",
  ],
  [
    "First signed in",
    "names when the first successful sign-in happened, which is the only sign-in Weldall records. Its Audit history link opens the audit log filtered to this person's address.",
  ],
];

/**
 * A filter's accessible name: the field it searches plus the value it holds, so the field and its
 * clear action both say what is being filtered, not only what kind of filter it is.
 */
function filterName(field: string, value: string): string {
  return value ? `${field}: ${value}` : field;
}

export function UsersTable() {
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
  const usersQuery = useQuery(
    trpc.admin.users.list.queryOptions({
      page,
      pageSize: PAGE_SIZE,
      q,
      sort: sortingToUserSort(sorting),
    }),
  );
  // One request for the whole page instead of a scope query per person. A tRPC client that does not
  // expose the assignment router leaves the column unstated rather than failing the table.
  const assignmentsQuery = useQuery(
    trpc.admin.assignments?.list.queryOptions({ page: 1, pageSize: PAGE_SIZE }) ?? {
      enabled: false,
      queryFn: () => Promise.resolve(null),
      queryKey: ["admin", "assignments", "unavailable"],
    },
  );
  const assignmentByEmail = useMemo(() => {
    const items = assignmentsQuery.data?.items;
    return items
      ? new Map<string, PersonAssignment>(
          items.map((item) => [emailKey(item.email), { id: item.id, scopes: item.scopes }]),
        )
      : null;
  }, [assignmentsQuery.data]);
  const scopesCoverEveryAssignment =
    (assignmentsQuery.data?.items.length ?? 0) >= (assignmentsQuery.data?.total ?? 0);
  const users = usersQuery.data?.items ?? emptyUsers;
  const hasFixtureRows = users.some((user) => isTestAccount(user.email));
  const status = usersQuery.isPending
    ? "Loading people…"
    : usersQuery.error
      ? "Users could not be loaded."
      : tableResultCountText(usersQuery.data?.total ?? 0, Boolean(q), {
          one: "person",
          many: "people",
        });
  const columns = useMemo<ColumnDef<UserDto>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Name",
        size: 340,
        minSize: 180,
        maxSize: 520,
        cell: ({ getValue }) => {
          const name = getValue<string>();
          return <OverflowFade title={name}>{name}</OverflowFade>;
        },
      },
      {
        accessorKey: "email",
        header: "Email",
        size: 500,
        minSize: 240,
        maxSize: 760,
        cell: ({ getValue }) => {
          const email = getValue<string>();
          return <OverflowFade title={email}>{email}</OverflowFade>;
        },
      },
      {
        id: "scopes",
        header: "Direct scopes (own email assignment)",
        size: 360,
        minSize: 240,
        maxSize: 560,
        enableSorting: false,
        cell: ({ row }) => (
          <ScopesCell
            assignment={assignmentByEmail?.get(emailKey(row.original.email))}
            coversEveryAssignment={scopesCoverEveryAssignment}
            email={row.original.email}
            hasError={assignmentsQuery.isError}
            scopesLoaded={assignmentByEmail !== null}
          />
        ),
      },
      {
        accessorKey: "emailVerified",
        header: "Identity",
        size: 240,
        minSize: 160,
        maxSize: 300,
        enableSorting: false,
        cell: ({ getValue, row }) => (
          <div className="flex flex-wrap items-center gap-1">
            <Badge
              label={getValue<boolean>() ? "Verified" : "Unverified"}
              variant={getValue<boolean>() ? "success" : "warning"}
            />
            {isTestAccount(row.original.email) ? <Badge label="Test" variant="neutral" /> : null}
          </div>
        ),
      },
      {
        accessorKey: "createdAt",
        header: "First signed in",
        size: 440,
        minSize: 260,
        maxSize: 560,
        cell: ({ getValue, row }) => (
          <div className="flex flex-nowrap items-center gap-3 whitespace-nowrap">
            <time dateTime={timestampDateTime(getValue<string>())}>
              {formatTimestamp(getValue<string>())}
            </time>
            <a
              aria-label={`Audit history for ${row.original.email}`}
              className="underline"
              href={assignmentAuditHref(row.original.email)}
            >
              <Text color="secondary" type="supporting">
                Audit history
              </Text>
            </a>
          </div>
        ),
      },
    ],
    [assignmentByEmail, scopesCoverEveryAssignment],
  );
  const table = useReactTable({
    data: users,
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
        <TextInput
          hasClear
          isLabelHidden
          label={filterName("Find users", q)}
          onChange={(value) => void setTableQuery({ q: value || null, page: 1 })}
          placeholder="Find users…"
          size="lg"
          startIcon="search"
          value={q}
          width={280}
        />
      </HerocrumbsActions>
      <UsersOnboarding />
      {/* The marker's definition is readable text on the page that prints it, so the badge needs
          no tooltip to say what it means. */}
      {hasFixtureRows ? (
        <Text color="secondary" type="supporting">
          A row marked Test is a fixture account: the development stack seeds it under example.com
          and signs it in through the development login provider.
        </Text>
      ) : null}
      <ColumnLegend entries={usersColumnLegend} />
      {usersQuery.error ? (
        <Banner
          container="card"
          status="error"
          title="Could not load users"
          description={usersQuery.error.message}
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
            <ResizableTable
              className="admin-resizable-table table-fixed border-collapse text-left"
              name="Users"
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
                  const href = `/admin/users/${encodeURIComponent(row.original.id)}`;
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
                {!usersQuery.isPending && table.getRowModel().rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">
                        {q
                          ? "No people match this search."
                          : "No people are known to this server yet."}
                      </Text>
                    </TableCell>
                  </TableRow>
                ) : null}
                {usersQuery.isPending ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">Loading people…</Text>
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </ResizableTable>
          </Card>
        </TableContext.Provider>
        <div className="admin-table-footer">
          <Pagination
            label="User pages"
            onChange={(nextPage) => void setTableQuery({ page: nextPage })}
            page={page}
            pageSize={PAGE_SIZE}
            totalItems={usersQuery.data?.total ?? 0}
            variant="count"
          />
        </div>
      </div>
    </>
  );
}

function UsersOnboarding() {
  return (
    // Open by default: the column answers for direct scopes alone, so the sentence saying group
    // assignments grant access too has to be readable without a click.
    <details className="admin-explainer-disclosure" open>
      <summary className="cursor-pointer text-sm">Where accounts and access come from</summary>
      <div className="flex flex-col gap-1 pt-2">
        <Text color="secondary">
          People are not created here. An account appears after the first successful sign-in through
          a{" "}
          <a className="underline" href="/admin/login-providers">
            login provider
          </a>
          , and it holds no permissions until a{" "}
          <a className="underline" href="/admin/assignments/new">
            scope assignment
          </a>{" "}
          grants scopes to its address.
        </Text>
        <Text color="secondary">
          Administrator rights come from a scope assignment that grants{" "}
          <code>weldall:administer</code>, not from the account itself. Manage them in{" "}
          <a className="underline" href="/admin/assignments">
            scope assignments
          </a>
          .
        </Text>
        <Text color="secondary">
          Direct scopes are what this person&apos;s own email scope assignment grants. Group
          assignments grant scopes as well. The person&apos;s page lists the two together in its
          Access section, on the Scopes tab.
        </Text>
        <Text color="secondary">
          Weldall records the first successful sign-in and not the latest, so there is no last
          sign-in to show.
        </Text>
      </div>
    </details>
  );
}

/** The scopes a person holds, each `weldall:` key with its meaning, or why the row states none. */
function ScopesCell({
  assignment,
  email,
  scopesLoaded,
  coversEveryAssignment,
  hasError,
}: {
  assignment: PersonAssignment | undefined;
  email: string;
  scopesLoaded: boolean;
  coversEveryAssignment: boolean;
  hasError: boolean;
}) {
  if (hasError) return <Text color="secondary">Not available</Text>;
  if (!scopesLoaded) return null;
  if (!assignment) {
    return (
      <Text color="secondary">
        {coversEveryAssignment ? "No direct scopes" : "See the person page"}
      </Text>
    );
  }
  return (
    <div className="grid gap-1">
      <Text color="secondary" type="supporting">
        {assignment.scopes.length === 1 ? "1 scope" : `${assignment.scopes.length} scopes`}
      </Text>
      <a className="grid" href={assignmentHref(assignment.id)}>
        {/* The link names its destination in its own text, so the keys stay in its name. */}
        <span className="sr-only">Open the scope assignment for {email}</span>
        <ul className="m-0 grid list-none gap-1 p-0">
          {assignment.scopes.map((key) => (
            <li className="grid" key={key}>
              <code className="text-sm">{key}</code>
              {SYSTEM_SCOPE_MEANINGS[key] ? (
                <Text color="secondary" type="supporting">
                  {SYSTEM_SCOPE_MEANINGS[key]}
                </Text>
              ) : null}
            </li>
          ))}
        </ul>
      </a>
    </div>
  );
}

/** Where a person's own email assignment is edited, so the grant behind a scope is one click. */
function assignmentHref(id: string) {
  return `/admin/assignments/${encodeURIComponent(id)}`;
}

function sortingToUserSort(sorting: SortingState) {
  const first = sorting[0] ?? { id: "createdAt", desc: true };
  return `${first.id}.${first.desc ? "desc" : "asc"}` as
    "name.asc" | "name.desc" | "email.asc" | "email.desc" | "createdAt.asc" | "createdAt.desc";
}
