"use client";

import { useMemo, useState } from "react";
import { Card } from "@astryxdesign/core/Card";
import { Badge, type BadgeVariant } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import {
  DateRangeInput,
  type DateRange,
  type DateRangePreset,
} from "@astryxdesign/core/DateRangeInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Layout, LayoutContent, LayoutFooter } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Pagination } from "@astryxdesign/core/Pagination";
import { Selector } from "@astryxdesign/core/Selector";
import {
  TableBody,
  TableCell,
  TableContext,
  TableHeaderCell,
  TableRow,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TimeInput, type ISOTimeString } from "@astryxdesign/core/TimeInput";
import { useQuery } from "@tanstack/react-query";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type PaginationState,
  type SortingState,
  type Updater,
} from "@tanstack/react-table";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { AUDIT_EVENT_TYPES, type AuditEventDto, type AuditEventType } from "@/lib/audit";
import { auditEventCopy, auditResultCountText } from "@/lib/audit-event-labels";
import { useTRPC } from "@/trpc/react";
import { formatTimestamp, timestampDateTime } from "../../_components/format-timestamp";
import { FixtureBadge, isFixtureEmail } from "../fixture-badge";
import { developmentSeedMachineClientIds } from "../machines/machine-audit";
import {
  isInteractiveTableTarget,
  OverflowFade,
  ResizableTable,
  ResizableTableHeader,
  rowHeaderStyle,
  TableRowAction,
} from "../resizable-table";
import { createSortingParser, resolveUpdater } from "../table-state";
import { ColumnLegend, type ColumnLegendEntry } from "../connections/connections-table";

/** One sentence per column, in the order the columns print. */
const auditColumnLegend: readonly ColumnLegendEntry[] = [
  ["Occurred", "names when the event was recorded, in UTC."],
  ["Type", "names the event in plain language, with its raw code underneath."],
  ["User / actor", "names who caused it and what kind of actor they are."],
  ["Outcome", "names whether the action succeeded, was refused, or failed."],
  ["Subject", "names the object the event is about."],
];

const PAGE_SIZE = 200;
const sortingParser = createSortingParser(new Set(["occurredAt"]), [
  { id: "occurredAt", desc: true },
]);
const outcomes = ["success", "denied", "failed"] as const;
/** Routine token issuance: one row per sign-in and one per CLI call, so it drowns the rest. */
const ROUTINE_TOKEN_EVENT_TYPES: ReadonlySet<string> = new Set([
  "id_jag.issued",
  "machine_token.issued",
]);
/** Who acted, in the product's own words: the column is "User / actor", so the type under the
 *  value is what separates a person from the machine client named beside them. */
const ACTOR_TYPE_LABELS: Record<string, string> = {
  user: "User",
  machine: "Machine client",
  oauth_client: "OAuth client",
  anonymous: "Anonymous",
};
/** One sentence, printed once above the rows, that defines the acronym their labels lead with. */
const ID_JAG_DEFINITION =
  "An ID-JAG is the short-lived signed grant Weldall gives a desktop client so it can obtain access to one downstream service, and one row means one client received one.";
/** The same definition, in the legend entry a reader reads before the rows instead of beside them. */
const idJagSubjectLegend: ColumnLegendEntry = [
  "Subject",
  `names the object the event is about. ${ID_JAG_DEFINITION}`,
];
/** What "routine" stands for, in the codes a reader can match against the server source. */
const ROUTINE_TOKEN_DEFINITION =
  "Routine token rows are id_jag.issued, one per desktop client grant, and machine_token.issued, one per CLI token.";
const eventTypeOptions = AUDIT_EVENT_TYPES.map((value) => ({
  value,
  label: `${auditEventCopy(value).label} (${value})`,
}));
type AuditListFilters = {
  from?: string;
  to?: string;
  eventType?: AuditEventType;
  outcome?: (typeof outcomes)[number];
  email?: string;
  userId?: string;
};
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;
/** A stored instant, the shape every timestamp field in the metadata carries. */
const isoInstantPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
/** The whole day each end of a range covers when the URL names a day and no hour. */
const DAY_START = "00:00" as ISOTimeString;
const DAY_END = "23:59" as ISOTimeString;
// A cuid or a uuid names nothing a reader can recognise, so the cell prints neither. The server's
// label rule skips the same shapes, and a client cannot import it.
const opaqueSubjectId =
  /^(?:c[a-z0-9]{20,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
/** The stored object's own admin page, for the subject types that have one. */
const OBJECT_ROUTES: Record<string, { path: string; takesId?: true }> = {
  machine_client: { path: "/admin/machines", takesId: true },
  skill: { path: "/admin/skills", takesId: true },
  "login-provider": { path: "/admin/login-providers", takesId: true },
  email_scope_assignment: { path: "/admin/assignments", takesId: true },
  group_scope_assignment: { path: "/admin/group-assignments", takesId: true },
  connection: { path: "/admin/connections", takesId: true },
  cli_settings: { path: "/admin/cli" },
};
type AuditRow = Omit<AuditEventDto, "metadata"> & {
  metadata?: unknown;
  subjectLabel?: string | null;
};
const emptyAuditEvents: AuditRow[] = [];

export function AuditEventsTable({ userId }: { userId?: string } = {}) {
  const trpc = useTRPC();
  const [selectedEvent, setSelectedEvent] = useState<AuditRow | null>(null);
  const [
    {
      from,
      to,
      eventType,
      outcome,
      actorEmail,
      subject: subjectQuery = "",
      routine,
      page,
      sort: sorting,
    },
    setTableQuery,
  ] = useQueryStates(
    {
      from: parseAsString.withDefault(""),
      to: parseAsString.withDefault(""),
      eventType: parseAsString.withDefault(""),
      outcome: parseAsString.withDefault(""),
      actorEmail: parseAsString.withDefault(""),
      subject: parseAsString.withDefault(""),
      // The view switch lives in the URL like the filters, so a saved view carries it. Only the
      // one value that shows the routine rows is read; every other value hides them.
      routine: parseAsString.withDefault(""),
      page: parseAsInteger.withDefault(1),
      sort: sortingParser,
    },
    { history: "replace", shallow: true },
  );
  const selectedEventType = AUDIT_EVENT_TYPES.includes(eventType as AuditEventType)
    ? (eventType as AuditEventType)
    : undefined;
  const selectedOutcome = outcomes.includes(outcome as (typeof outcomes)[number])
    ? (outcome as (typeof outcomes)[number])
    : undefined;
  const dateRange = toDateRange(from, to);
  const startTime = rangeTime(from, DAY_START);
  const endTime = rangeTime(to, DAY_END);
  const showRoutine = routine === "all";
  const subject = subjectQuery.trim();
  const hasFilters = Boolean(
    dateRange || selectedEventType || selectedOutcome || (!userId && actorEmail),
  );
  const currentPage = Math.max(1, page);
  const pagination = useMemo<PaginationState>(
    () => ({ pageIndex: currentPage - 1, pageSize: PAGE_SIZE }),
    [currentPage],
  );
  const columnFilters = useMemo<ColumnFiltersState>(
    () => [
      ...(dateRange ? [{ id: "occurredAt", value: dateRange }] : []),
      ...(selectedEventType ? [{ id: "eventType", value: selectedEventType }] : []),
      ...(selectedOutcome ? [{ id: "outcome", value: selectedOutcome }] : []),
      ...(!userId && actorEmail ? [{ id: "actor", value: actorEmail }] : []),
    ],
    [actorEmail, dateRange, selectedEventType, selectedOutcome, userId],
  );
  // One filter set feeds both the list query and the save link, so the file cannot drift from
  // the rows beside it. The outcome is held apart because the counts below need the set without it.
  const baseFilters: AuditListFilters = {
    ...(dateRange
      ? {
          from: rangeInstant(dateRange.start, startTime, DAY_START),
          to: rangeInstant(dateRange.end, endTime, DAY_END),
        }
      : {}),
    ...(selectedEventType ? { eventType: selectedEventType } : {}),
    ...(userId ? { userId } : actorEmail ? { email: actorEmail } : {}),
  };
  const listFilters: AuditListFilters = {
    ...baseFilters,
    ...(selectedOutcome ? { outcome: selectedOutcome } : {}),
  };
  const auditQuery = useQuery(
    trpc.admin.auditEvents.list.queryOptions({
      page: currentPage,
      pageSize: PAGE_SIZE,
      ...listFilters,
      ...(subject ? { subject } : {}),
      sort: sortingToAuditSort(sorting),
    }),
  );
  // Each outcome option counts what picking it would leave, so the three counts add up to the row
  // count of the same filters with no outcome set. Three calls because the list route has no
  // count-by-outcome mode, and one row each is enough to read its total.
  const countInput = { page: 1, pageSize: 1, ...baseFilters, ...(subject ? { subject } : {}) };
  const successCount = useQuery(
    trpc.admin.auditEvents.list.queryOptions({ ...countInput, outcome: "success" }),
  );
  const deniedCount = useQuery(
    trpc.admin.auditEvents.list.queryOptions({ ...countInput, outcome: "denied" }),
  );
  const failedCount = useQuery(
    trpc.admin.auditEvents.list.queryOptions({ ...countInput, outcome: "failed" }),
  );
  const outcomeCounts = {
    success: successCount.data?.total,
    denied: deniedCount.data?.total,
    failed: failedCount.data?.total,
  };
  const outcomeOptions = auditOutcomeOptions(outcomeCounts);
  const hasOutcomeCounts = outcomes.every((value) => outcomeCounts[value] !== undefined);
  const events = auditQuery.data?.items ?? emptyAuditEvents;
  const routineRows = events.filter(isRoutineTokenRow);
  const total = auditQuery.data?.total ?? 0;
  // The header row is a row too, so the count the table declares includes it.
  const rowCount = total + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const visibleEvents = events;
  // What this view leaves on screen and what it hides on the same page, so one sentence can
  // account for both against the number of rows the file will hold.
  const hiddenRowCount = showRoutine ? 0 : routineRows.length;
  const shownRowCount = visibleEvents.length - hiddenRowCount;
  // A page past the last one would print a range whose start is beyond its end, so the pager
  // never leaves the last page and the body says where the log actually ends.
  const pagerPage = Math.min(currentPage, totalPages);
  const pagePastEnd =
    !auditQuery.isPending && visibleEvents.length === 0 && total > 0 && currentPage > totalPages;
  // The marker repeats on every fixture row, so its meaning is stated once here instead.
  const hasFixtureRows = visibleEvents.some(isFixtureRow);
  const status = auditQuery.isPending
    ? "Loading audit events…"
    : auditQuery.error
      ? "Audit events could not be loaded."
      : subject
        ? `${auditQuery.data?.total ?? 0} events in the log match “${subject}”.`
        : auditResultCountText(auditQuery.data?.total ?? 0, hasFilters);
  const exportHref = auditExportHref(listFilters, subject, sortingToAuditSort(sorting));
  const hasIdJagRows = visibleEvents.some((event) => event.eventType.startsWith("id_jag."));
  // The acronym is defined where the Subject column is explained, and only when a row uses it.
  const legendEntries = hasIdJagRows
    ? auditColumnLegend.map((entry) => (entry[0] === "Subject" ? idJagSubjectLegend : entry))
    : auditColumnLegend;
  // The pager sits above the rows as well as below them, so its count and page controls are
  // reachable before 200 rows. The two landmarks take different names because they are two.
  const pagerLabel = userId ? "User audit event pages" : "Audit event pages";
  const pager = (label: string) => (
    <Pagination
      label={label}
      onChange={(nextPage) => table.setPageIndex(nextPage - 1)}
      page={pagerPage}
      pageSize={pagination.pageSize}
      totalItems={total}
      variant="count"
    />
  );
  const columns = useMemo<ColumnDef<AuditRow>[]>(
    () => [
      {
        accessorKey: "occurredAt",
        header: "Occurred",
        size: 260,
        minSize: 240,
        maxSize: 420,
        cell: ({ getValue }) => (
          <time
            className="inline-block min-w-[14rem] whitespace-nowrap"
            dateTime={timestampDateTime(getValue<string>())}
          >
            {formatTimestamp(getValue<string>())}
          </time>
        ),
      },
      {
        accessorKey: "eventType",
        header: "Type",
        size: 300,
        minSize: 220,
        maxSize: 460,
        enableSorting: false,
        cell: ({ row, getValue }) => {
          const eventType = getValue<string>();
          return (
            <div className="grid gap-0.5">
              <Text type="body">{auditEventCopy(eventType).label}</Text>
              <Text color="secondary" type="supporting">
                <code>{eventType}</code>
              </Text>
              {auditChangeLines(row.original.metadata).map((line) => (
                <Text key={line} color="secondary" type="supporting">
                  {line}
                </Text>
              ))}
            </div>
          );
        },
      },
      {
        id: "actor",
        accessorFn: (event) => event.actorEmail ?? event.actorId,
        header: "User / actor",
        size: 300,
        minSize: 200,
        maxSize: 560,
        enableSorting: false,
        cell: ({ row, getValue }) => {
          const actor = getValue<string>();
          return (
            <div className="grid gap-0.5">
              <span className="inline-flex flex-wrap items-baseline gap-2">
                <OverflowFade title={actor}>{actor}</OverflowFade>
                {isFixtureRow(row.original) ? <FixtureBadge /> : null}
              </span>
              <Text color="secondary" type="supporting">
                {actorTypeLabel(row.original.actorType)}
              </Text>
            </div>
          );
        },
      },
      {
        accessorKey: "outcome",
        header: "Outcome",
        size: 180,
        minSize: 160,
        maxSize: 320,
        enableSorting: false,
        cell: ({ getValue }) => (
          <Badge
            label={getValue<string>()}
            variant={outcomeVariant(getValue<AuditEventDto["outcome"]>())}
          />
        ),
      },
      {
        id: "subject",
        header: "Subject",
        size: 280,
        minSize: 180,
        maxSize: 480,
        enableSorting: false,
        cell: ({ row }) => {
          const event = row.original;
          const label = event.subjectLabel ?? event.subjectId;
          if (!label) return <Text color="secondary">None</Text>;
          const objectHref = auditObjectHref(event);
          const assignmentHref = auditAssignmentHref(event);
          return (
            <div className="grid gap-0.5">
              <span className="inline-flex flex-wrap items-baseline gap-2">
                <Text color="secondary" type="supporting">
                  Object
                </Text>
                <OverflowFade title={label}>
                  <Link href={objectHref ?? auditSubjectHref(event)} className="underline">
                    <Text>{label}</Text>
                  </Link>
                </OverflowFade>
              </span>
              {auditSubjectDetails(event, label).map(([name, value]) => (
                <Text key={name} color="secondary" type="supporting">
                  {name} <code>{value}</code>
                </Text>
              ))}
              {objectHref ? (
                <Link href={auditSubjectHref(event)} className="underline">
                  <Text color="secondary" type="supporting">
                    Events in the log
                  </Text>
                </Link>
              ) : null}
              {assignmentHref ? (
                <Link href={assignmentHref} className="underline">
                  <Text color="secondary" type="supporting">
                    What this person holds
                  </Text>
                </Link>
              ) : null}
            </div>
          );
        },
      },
    ],
    [],
  );
  const table = useReactTable<AuditRow>({
    data: visibleEvents,
    columns,
    state: { sorting, pagination, columnFilters },
    manualSorting: true,
    manualPagination: true,
    manualFiltering: true,
    columnResizeMode: "onChange",
    rowCount: auditQuery.data?.total ?? 0,
    onSortingChange: (updater: Updater<SortingState>) => {
      void setTableQuery({ sort: resolveUpdater(updater, sorting), page: 1 });
    },
    onPaginationChange: (updater: Updater<PaginationState>) => {
      const next = resolveUpdater(updater, pagination);
      void setTableQuery({ page: next.pageIndex + 1 });
    },
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <>
      <div aria-label="Audit log filters" className="admin-audit-filters" role="search">
        <DateRangeInput
          hasClear
          isLabelHidden
          label="Occurred"
          onChange={(range) =>
            void setTableQuery({
              from: range ? rangeParam(range.start, startTime, DAY_START) : null,
              to: range ? rangeParam(range.end, endTime, DAY_END) : null,
              page: 1,
            })
          }
          placeholder="From – to, in UTC"
          presets={auditPeriodPresets()}
          value={dateRange}
          width={300}
        />
        {/* An hour narrows the range the control above sets; the day it falls on comes from it. */}
        <TimeInput
          disabledMessage="Pick a date range first."
          hourFormat="24h"
          isDisabled={!dateRange}
          label="From time"
          onChange={(value) =>
            void setTableQuery({
              from: dateRange ? rangeParam(dateRange.start, value ?? DAY_START, DAY_START) : null,
              page: 1,
            })
          }
          value={startTime}
          width={120}
        />
        <TimeInput
          disabledMessage="Pick a date range first."
          hourFormat="24h"
          isDisabled={!dateRange}
          label="To time"
          onChange={(value) =>
            void setTableQuery({
              to: dateRange ? rangeParam(dateRange.end, value ?? DAY_END, DAY_END) : null,
              page: 1,
            })
          }
          value={endTime}
          width={120}
        />
        <Selector
          hasClear
          isLabelHidden
          label="Type"
          onChange={(value) => void setTableQuery({ eventType: value, page: 1 })}
          options={eventTypeOptions}
          placeholder="All event types"
          value={selectedEventType ?? null}
          width={260}
        />
        <Selector
          hasClear
          isLabelHidden
          label="Outcome"
          onChange={(value) => void setTableQuery({ outcome: value, page: 1 })}
          options={outcomeOptions}
          placeholder="All outcomes"
          value={selectedOutcome ?? null}
          width={180}
        />
        {hasOutcomeCounts ? (
          <Text color="secondary" type="supporting">
            {outcomeOptions.map((option) => option.label).join(" · ")}
          </Text>
        ) : null}
        {!userId ? (
          <TextInput
            hasClear
            isLabelHidden
            label="User / actor"
            onChange={(value) => void setTableQuery({ actorEmail: value || null, page: 1 })}
            placeholder="User, actor or client id contains…"
            startIcon="search"
            value={actorEmail}
            width={280}
          />
        ) : null}
        <TextInput
          hasClear
          isLabelHidden
          label="Subject"
          onChange={(value) => void setTableQuery({ subject: value || null, page: 1 })}
          placeholder="Subject, key or client id…"
          startIcon="search"
          value={subjectQuery}
          width={260}
        />
        {routineRows.length ? (
          <div className="grid gap-0.5">
            <Button
              aria-pressed={showRoutine}
              label={
                showRoutine
                  ? `Hide ${routineRowText(routineRows.length)}`
                  : `Show ${routineRowText(routineRows.length)}`
              }
              onClick={() => void setTableQuery({ routine: showRoutine ? null : "all" })}
              variant="secondary"
            />
            <Text color="secondary" type="supporting">
              {ROUTINE_TOKEN_DEFINITION}
            </Text>
          </div>
        ) : null}
        {/*
          A native anchor, not the router's link: Next prefetches a link as soon as it is on screen,
          so a router link here requested the export route on every page view. The route answers with
          a file download, which a client-side navigation cannot render either.
        */}
        <Link
          as="a"
          href={exportHref}
          label={userId ? "Save this user's audit rows as CSV" : "Save these audit rows as CSV"}
          className="underline"
        >
          Save CSV
        </Link>
        {!auditQuery.isPending && !auditQuery.error && !pagePastEnd ? (
          <Text color="secondary" type="supporting">
            {auditReconciledText(shownRowCount, hiddenRowCount, total)}
          </Text>
        ) : null}
      </div>
      {auditQuery.error ? (
        <Banner
          container="card"
          status="error"
          title={userId ? "Could not load user audit events" : "Could not load audit events"}
          description={auditQuery.error.message}
        />
      ) : null}
      {hasFixtureRows ? (
        <div
          aria-label="Audit row marker legend"
          className="flex flex-wrap items-center gap-2"
          role="group"
        >
          <FixtureBadge />
          <Text color="secondary" type="supporting">
            Rows carrying this marker are fixture accounts: the development stack seeds them under
            example.com and signs them in through the development login provider, and it seeds the
            machine clients its token rows name.
          </Text>
        </div>
      ) : null}
      <ColumnLegend entries={legendEntries} />
      <div>
        {totalPages > 1 ? (
          <div className="admin-table-footer">{pager(`${pagerLabel} above the rows`)}</div>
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
              aria-rowcount={rowCount}
              className="admin-resizable-table table-fixed border-collapse text-left"
              name={userId ? "User audit events" : "Audit events"}
              status={
                <div className="grid gap-0.5">
                  <Text color="secondary" type="supporting">
                    {status}
                  </Text>
                  {dateRange ? (
                    <Text color="secondary" type="supporting">
                      {auditPeriodText(dateRange, startTime, endTime)}
                    </Text>
                  ) : null}
                </div>
              }
              style={{ minWidth: "100%", width: table.getTotalSize() }}
            >
              <ResizableTableHeader table={table} />
              <TableBody>
                {table.getRowModel().rows.map((row, rowIndex) => {
                  const rowName = auditRowName(row.original);
                  return (
                    <TableRow
                      key={row.id}
                      aria-label={rowName}
                      aria-rowindex={rowIndex + 2}
                      data-clickable="true"
                      // The row keeps its place in the log and its markers; `hidden` takes it out
                      // of the view and the accessibility tree until the view switch shows it.
                      hidden={!showRoutine && isRoutineTokenRow(row.original)}
                      onClick={(event) => {
                        if (isInteractiveTableTarget(event.target, event.currentTarget)) return;
                        setSelectedEvent(row.original);
                      }}
                    >
                      {row.getVisibleCells().map((cell, index) =>
                        index === 0 ? (
                          <TableHeaderCell
                            key={cell.id}
                            // The row header names the object the event is about, not the
                            // control that opens its details.
                            aria-label={auditObjectName(row.original)}
                            scope="row"
                            style={{ width: cell.column.getSize(), ...rowHeaderStyle }}
                          >
                            <TableRowAction
                              expanded={selectedEvent?.id === row.original.id}
                              // The row header beside it names the object, so the control names
                              // only what it does instead of repeating 200 characters of row.
                              label="Show details for this event"
                              onActivate={() => setSelectedEvent(row.original)}
                            >
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </TableRowAction>
                          </TableHeaderCell>
                        ) : (
                          <TableCell key={cell.id} style={{ width: cell.column.getSize() }}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ),
                      )}
                    </TableRow>
                  );
                })}
                {!auditQuery.isPending && table.getRowModel().rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      {pagePastEnd ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Text color="secondary">
                            {`This page is past the end of the log, which holds ${total} audit ${
                              total === 1 ? "event" : "events"
                            } on ${totalPages} ${totalPages === 1 ? "page" : "pages"}.`}
                          </Text>
                          <Button
                            label={`Go to page ${totalPages}`}
                            onClick={() => void setTableQuery({ page: totalPages })}
                            variant="secondary"
                          />
                        </div>
                      ) : (
                        <Text color="secondary">
                          {userId
                            ? "No audit events for this user match these filters."
                            : "No audit events match these filters."}
                        </Text>
                      )}
                    </TableCell>
                  </TableRow>
                ) : null}
                {/* Every row on this page is one the default view hides, so the body names the
                    count and offers the switch here rather than reading as a blank table. */}
                {!auditQuery.isPending &&
                table.getRowModel().rows.length > 0 &&
                shownRowCount === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <div className="flex flex-wrap items-center gap-2">
                        <Text>
                          {`All ${visibleEvents.length} ${visibleEvents.length === 1 ? "row" : "rows"} on this page are routine token rows, hidden by this view.`}
                        </Text>
                        <Button
                          label={`Show ${routineRowText(visibleEvents.length)}`}
                          onClick={() => void setTableQuery({ routine: "all" })}
                          variant="secondary"
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ) : null}
                {auditQuery.isPending ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">Loading audit events…</Text>
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </ResizableTable>
          </Card>
        </TableContext.Provider>
        <div className="admin-table-footer">{totalPages > 1 ? pager(pagerLabel) : null}</div>
      </div>
      {selectedEvent ? (
        <Dialog
          isOpen
          maxHeight="calc(100vh - 32px)"
          onOpenChange={(isOpen) => {
            if (!isOpen) setSelectedEvent(null);
          }}
          purpose="info"
          width="min(800px, calc(100vw - 32px))"
        >
          <Layout
            header={
              <DialogHeader
                hasDivider
                onOpenChange={(isOpen) => {
                  if (!isOpen) setSelectedEvent(null);
                }}
                title={auditEventCopy(selectedEvent.eventType).label}
              />
            }
            content={
              <LayoutContent>
                <div className="grid gap-2">
                  <Text>{auditEventCopy(selectedEvent.eventType).description}</Text>
                  <Text color="secondary" type="supporting">
                    <code>{selectedEvent.eventType}</code>
                  </Text>
                  <pre className="m-0 overflow-auto whitespace-pre-wrap text-xs">
                    {auditDetailJson(selectedEvent)}
                  </pre>
                </div>
              </LayoutContent>
            }
            footer={
              <LayoutFooter hasDivider>
                <div className="flex justify-end">
                  <Button
                    label="Close"
                    onClick={() => setSelectedEvent(null)}
                    variant="secondary"
                  />
                </div>
              </LayoutFooter>
            }
          />
        </Dialog>
      ) : null}
    </>
  );
}

/**
 * The day one end of the range covers. The URL carries either the day alone or the instant a time
 * field turned it into, so both read the same way.
 */
function rangeDay(value: string): string | null {
  const day = value.slice(0, 10);
  return isoDatePattern.test(day) && (day === value || isoInstantPattern.test(value)) ? day : null;
}

/** The hour one end covers, or the whole day when the URL names only a day. */
function rangeTime(value: string, wholeDay: ISOTimeString): ISOTimeString {
  // Both shapes are already checked: a slice of the matched instant, or the constant.
  return (isoInstantPattern.test(value) ? value.slice(11, 16) : wholeDay) as ISOTimeString;
}

/** The first or last instant one end covers, with the whole day spelled out. */
function rangeInstant(day: string, time: ISOTimeString, wholeDay: ISOTimeString): string {
  return time === wholeDay
    ? `${day}T${wholeDay === DAY_START ? "00:00:00.000" : "23:59:59.999"}Z`
    : `${day}T${time}:00.000Z`;
}

/** What the URL holds for one end: the day alone when it covers the whole day, else the instant. */
function rangeParam(day: string, time: ISOTimeString, wholeDay: ISOTimeString): string {
  return time === wholeDay ? day : rangeInstant(day, time, wholeDay);
}

function toDateRange(from: string, to: string): DateRange | null {
  const start = rangeDay(from);
  const end = rangeDay(to);
  return start && end ? ({ start, end } as DateRange) : null;
}

/** The outcome options, each carrying what selecting it would leave on screen. */
export function auditOutcomeOptions(
  counts: Partial<Record<(typeof outcomes)[number], number | undefined>>,
): { value: string; label: string }[] {
  return outcomes.map((value) => {
    const count = counts[value];
    return { value, label: count === undefined ? value : `${value} (${count})` };
  });
}

/**
 * The periods a reader asks for, each filling both ends of the range. The control stores whole
 * days, so every preset starts at a day boundary and ends today; "Today" is the 24-hour one.
 */
export function auditPeriodPresets(today: Date = new Date()): DateRangePreset[] {
  const end = isoDay(today);
  return [
    { label: "Today", getRange: () => ({ start: end, end }) },
    { label: "Last 7 days", getRange: () => ({ start: daysBefore(today, 6), end }) },
    { label: "Last 30 days", getRange: () => ({ start: daysBefore(today, 29), end }) },
    { label: "This quarter", getRange: () => ({ start: quarterStart(today), end }) },
  ];
}

/**
 * The resolved range in the page's one zone, so both ends and the inclusion of the last day are on
 * screen beside the row count they filter. An hour the reader set replaces the whole-day edge.
 */
function auditPeriodText(
  range: DateRange,
  startTime: ISOTimeString,
  endTime: ISOTimeString,
): string {
  return startTime === DAY_START && endTime === DAY_END
    ? `Period: ${range.start} 00:00 UTC to ${range.end} 23:59 UTC, both days included.`
    : `Period: ${range.start} ${startTime} UTC to ${range.end} ${endTime} UTC, both ends included.`;
}

/** A day boundary in UTC, the only zone the range and the Occurred column share. */
function isoDay(date: Date): DateRange["start"] {
  return date.toISOString().slice(0, 10) as DateRange["start"];
}

function daysBefore(date: Date, days: number): DateRange["start"] {
  const earlier = new Date(date);
  earlier.setUTCDate(earlier.getUTCDate() - days);
  return isoDay(earlier);
}

/** The first day of the quarter the given day falls in. */
function quarterStart(date: Date): DateRange["start"] {
  const firstMonth = Math.floor(date.getUTCMonth() / 3) * 3;
  return isoDay(new Date(Date.UTC(date.getUTCFullYear(), firstMonth, 1)));
}

/** A row of routine token issuance, which the default view hides. */
function isRoutineTokenRow(event: AuditRow): boolean {
  return ROUTINE_TOKEN_EVENT_TYPES.has(event.eventType);
}

/** "1 routine token row" reads as a count, so the switch says one row where there is one. */
function routineRowText(count: number): string {
  return `${count} routine token ${count === 1 ? "row" : "rows"}`;
}

/**
 * One sentence that accounts for every count a reader would otherwise have to compare across the
 * page: the rows this view shows, the rows it hides, and the audit events the file will hold. The
 * file is built from the filters, not from the view switch, so its count is the whole match.
 */
export function auditReconciledText(shown: number, hidden: number, saved: number): string {
  const savedNoun = saved === 1 ? "audit event" : "audit events";
  if (shown + hidden === 0) {
    return saved === 0
      ? "No rows on this page; the CSV holds no matching audit events."
      : `No rows on this page; the CSV holds all ${saved} matching ${savedNoun}.`;
  }
  if (hidden === 0) {
    return `All ${shown} rows on this page are shown; the CSV holds all ${saved} matching ${savedNoun}.`;
  }
  return `${shown} of ${shown + hidden} rows on this page are shown and ${hidden} are hidden as routine token rows; the CSV holds all ${saved} matching ${savedNoun}.`;
}

function sortingToAuditSort(sorting: SortingState) {
  return sorting[0]?.desc === false ? "occurredAt.asc" : "occurredAt.desc";
}

/** The same object rule the export applies, so a filtered view and its saved file agree. */
/** The save link carries the list's own filter set, so the file holds the rows the table shows. */
function auditExportHref(filters: AuditListFilters, subject: string, sort: string): string {
  const params = new URLSearchParams({ sort });
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  if (subject) params.set("subject", subject);
  return `/admin/audit/export?${params.toString()}`;
}

/**
 * The log filtered to the subject this row prints, so the link opens the rows the cell names. The
 * event type is left out: it narrows the log to one kind of event and hides the rest of the
 * subject's history. A row that names no object falls back to the actor it names.
 */
function auditSubjectHref(event: AuditRow): string {
  const params = new URLSearchParams();
  if (event.subjectLabel) params.set("subject", event.subjectLabel);
  else if (event.actorEmail) params.set("email", event.actorEmail);
  return `/admin/audit?${params.toString()}`;
}

/** The stored object's own page, when its subject type has one and the row carries its id. */
function auditObjectHref(event: AuditRow): string | null {
  const route = OBJECT_ROUTES[event.subjectType ?? ""];
  if (!route) return null;
  if (!route.takesId) return route.path;
  const subjectId = event.subjectId?.trim();
  return subjectId ? `${route.path}/${encodeURIComponent(subjectId)}` : null;
}

/**
 * The values under the object's name, each labelled, so a reader can tell the object from the token
 * and from the key. The stored object's own id is printed when the label only names its kind: a
 * CLI or login-provider row is labelled with its kind, so the id is what tells two of them apart.
 * A row whose label already is the id prints it once, and an opaque id is never printed.
 *
 * A token row prints the key that signed it under its own label: the key is not the credential the
 * row is about, so it is never called one, but without it a reader cannot tell which key signed.
 * An ID-JAG row prints the resource it reached and the scopes it carried, which its label does not.
 */
function auditSubjectDetails(
  event: AuditRow,
  label: string,
): ReadonlyArray<readonly [name: string, value: string]> {
  const metadata = asRecord(event.metadata) ?? {};
  const details: Array<readonly [string, string]> = [];
  const tokenId = textId(metadata.jti);
  if (tokenId) details.push(["Token", tokenId]);
  const subjectId = textId(event.subjectId);
  if (
    subjectId &&
    subjectId !== label &&
    subjectId !== tokenId &&
    !opaqueSubjectId.test(subjectId)
  ) {
    details.push([subjectIdLabel(metadata, subjectId), subjectId]);
  }
  const keyId = textId(metadata.kid);
  if (keyId && event.subjectType === "machine_key") details.push(["Key", keyId]);
  if (keyId && event.eventType.startsWith("machine_token.")) {
    details.push(["Signing key", keyId]);
  }
  if (event.eventType.startsWith("id_jag.")) {
    const resource = textId(metadata.resource);
    if (resource) details.push(["Resource", resource]);
    const scopes = Array.isArray(metadata.grantedScopes) ? metadata.grantedScopes : [];
    if (scopes.length) details.push(["Scopes", scopes.map(String).join(", ")]);
  }
  return details;
}

/**
 * What the row's own id names: the resource the event was about, or the stored object itself. The
 * metadata decides, so a resource url is never called a token.
 */
function subjectIdLabel(metadata: Record<string, unknown>, subjectId: string): string {
  return subjectId === textId(metadata.resource) || subjectId === textId(metadata.audience)
    ? "Resource"
    : "Object ID";
}

function textId(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** A person's row answers "what does this person hold" on the assignment view, filtered to them. */
function auditAssignmentHref(event: AuditRow): string | null {
  return event.subjectType === "email_scope_assignment" && event.subjectLabel
    ? `/admin/assignments?q=${encodeURIComponent(event.subjectLabel)}`
    : null;
}

/**
 * The row's accessible name: one labelled field per column, so a reader hears where each value
 * starts, with the object it is about among them. The overview names its link with
 * auditEventRowName, which reads as a sentence. The row header cell, not this sentence, is what
 * names the object. The change and the actor's type are cell text, not part of this summary.
 */
function auditRowName(event: AuditRow): string {
  return [
    `Occurred: ${formatTimestamp(event.occurredAt)}`,
    `Type: ${auditEventCopy(event.eventType).label} (${event.eventType})`,
    `User / actor: ${event.actorEmail ?? event.actorId}`,
    `Outcome: ${event.outcome}`,
    `Subject: ${event.subjectLabel ?? event.subjectId ?? "None"}`,
  ].join("; ");
}

/**
 * The object the event is about, in the words a reader recognises it by: its label, else its id,
 * else the kind of event when the event names no object at all.
 */
function auditObjectName(event: AuditRow): string {
  return event.subjectLabel ?? event.subjectId ?? auditEventCopy(event.eventType).label;
}

/** The actor's type in the page's words; an unknown type still reads as itself. */
function actorTypeLabel(actorType: string): string {
  return ACTOR_TYPE_LABELS[actorType] ?? actorType;
}

/**
 * A row the development seed wrote: a person under the fixture domain, or one of the machine
 * clients the seed issues tokens for. A machine row carries no email, so the address rule cannot
 * see it, and the seeded client id is the only thing that names it.
 */
function isFixtureRow(event: AuditRow): boolean {
  if (isFixtureEmail(event.actorEmail)) return true;
  if (event.actorType !== "machine") return false;
  return [event.clientId, event.actorId].some((clientId) =>
    developmentSeedMachineClientIds.some((seeded) => seeded === clientId),
  );
}

/**
 * The change the row records, read from the before and after the metadata carries. A row whose
 * metadata holds neither says nothing here, and the type label still names what happened.
 */
function auditChangeLines(metadata: unknown): string[] {
  const record = asRecord(metadata);
  if (!record) return [];
  const lines: string[] = [];
  const before = asRecord(record.before);
  const after = asRecord(record.after);
  // A create or a delete has only one side, and its type label already says which.
  if (before && after) lines.push(...fieldDeltas(before, after));
  for (const [key, value] of Object.entries(record)) {
    const pair = changePair(key);
    if (!pair) continue;
    const [afterKey, field] = pair;
    if (!(afterKey in record)) continue;
    const line = changeLine(field, value, record[afterKey]);
    if (line) lines.push(line);
  }
  const changedFields = record.changedFields;
  if (Array.isArray(changedFields) && changedFields.length) {
    lines.push(`Changed: ${changedFields.map(changeValue).join(", ")}`);
  }
  // A replaced client secret is a change no value can show.
  if (record.secretChanged === true) lines.push("Client secret replaced");
  return lines;
}

/**
 * The two field-name conventions the writers use, read as one: `beforeX` beside `afterX`, or
 * `xBefore` beside `xAfter`. The version counter is bookkeeping, not a change.
 */
function changePair(key: string): readonly [string, string] | null {
  const prefix = "before";
  if (key.startsWith(prefix) && key.length > prefix.length) {
    return [`after${key.slice(prefix.length)}`, lowerFirst(key.slice(prefix.length))];
  }
  const suffix = "Before";
  if (key.endsWith(suffix)) {
    const field = key.slice(0, -suffix.length);
    return field === "version" ? null : [`${field}After`, field];
  }
  return null;
}

/** Every field the two snapshots disagree on, printed with the value it replaced. */
function fieldDeltas(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((field) => field !== "version")
    .map((field) => changeLine(field, before[field], after[field]))
    .filter((line): line is string => line !== null);
}

/** One field's old and new value, or nothing when the two print alike. */
function changeLine(field: string, before: unknown, after: unknown): string | null {
  const from = changeValue(before);
  const to = changeValue(after);
  return from === to ? null : `${field}: ${from} \u2192 ${to}`;
}

/**
 * A value as a reader compares it: a word for a boolean, the page's timestamp for an instant, and
 * a shortened digest, because 64 hex characters tell no one which value is which.
 */
function changeValue(value: unknown): string {
  if (value === null || value === undefined) return "none";
  if (typeof value === "boolean") return value ? "on" : "off";
  if (Array.isArray(value)) return value.length ? value.map(changeValue).join(", ") : "none";
  if (typeof value === "object") return JSON.stringify(value);
  const text = String(value);
  if (isoInstantPattern.test(text)) return formatTimestamp(text);
  if (/^[a-f0-9]{16,}$/i.test(text)) return `${text.slice(0, 8)}\u2026`;
  return text === "" ? "none" : text;
}

/** The detail panel is a data dump, but an instant in it still reads in the page's one format. */
export function auditDetailJson(event: unknown): string {
  return JSON.stringify(
    event,
    (_key, value: unknown) =>
      typeof value === "string" && isoInstantPattern.test(value) ? formatTimestamp(value) : value,
    2,
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function lowerFirst(value: string): string {
  return value.charAt(0).toLowerCase() + value.slice(1);
}

function outcomeVariant(outcome: AuditEventDto["outcome"]): BadgeVariant {
  return outcome === "success" ? "success" : outcome === "denied" ? "warning" : "error";
}
