"use client";

import { useMemo, useState } from "react";
import { Card } from "@astryxdesign/core/Card";
import { Badge, type BadgeVariant } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { DateRangeInput, type DateRange } from "@astryxdesign/core/DateRangeInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Layout, LayoutContent, LayoutFooter } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Pagination } from "@astryxdesign/core/Pagination";
import { Selector } from "@astryxdesign/core/Selector";
import { TableBody, TableCell, TableContext, TableRow } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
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
import { auditEventCopy, auditEventRowName, auditResultCountText } from "@/lib/audit-event-labels";
import { useTRPC } from "@/trpc/react";
import { FixtureBadge, isFixtureEmail } from "../fixture-badge";
import {
  isInteractiveTableTarget,
  OverflowFade,
  ResizableTable,
  ResizableTableHeader,
  TableRowAction,
} from "../resizable-table";
import { createSortingParser, resolveUpdater } from "../table-state";

const PAGE_SIZE = 200;
const sortingParser = createSortingParser(new Set(["occurredAt"]), [
  { id: "occurredAt", desc: true },
]);
const outcomes = ["success", "denied", "failed"] as const;
const outcomeOptions = outcomes.map((value) => ({ value, label: value }));
/**
 * The plain name for the family whose shared label leads with an acronym. A reader meets what
 * happened first, and the label and the raw code stay underneath it.
 */
const PLAIN_EVENT_NAMES: Record<string, string> = {
  "id_jag.issued": "Desktop client access grant issued",
  "id_jag.denied": "Desktop client access grant refused",
  "id_jag.failed": "Desktop client access grant could not be signed",
};
/** One sentence, printed once above the rows, that defines the acronym those labels lead with. */
const ID_JAG_DEFINITION =
  "An ID-JAG is the short-lived signed grant Weldall gives a desktop client so it can obtain access to one downstream service, and one row means one client received one.";
const eventTypeOptions = AUDIT_EVENT_TYPES.map((value) => ({
  value,
  label: `${auditEventName(value)} (${value})`,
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
// The stored timestamp is UTC; the zone is printed so a reader does not have to assume one.
const zonedTimestamp = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "long",
});
type AuditRow = Omit<AuditEventDto, "metadata"> & {
  metadata?: unknown;
  subjectLabel?: string | null;
};
const emptyAuditEvents: AuditRow[] = [];

export function AuditEventsTable({ userId }: { userId?: string } = {}) {
  const trpc = useTRPC();
  const [selectedEvent, setSelectedEvent] = useState<AuditRow | null>(null);
  const [
    { from, to, eventType, outcome, actorEmail, subject: subjectQuery = "", page, sort: sorting },
    setTableQuery,
  ] = useQueryStates(
    {
      from: parseAsString.withDefault(""),
      to: parseAsString.withDefault(""),
      eventType: parseAsString.withDefault(""),
      outcome: parseAsString.withDefault(""),
      actorEmail: parseAsString.withDefault(""),
      subject: parseAsString.withDefault(""),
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
  // the rows beside it.
  const listFilters: AuditListFilters = {
    ...(dateRange
      ? {
          from: `${dateRange.start}T00:00:00.000Z`,
          to: `${dateRange.end}T23:59:59.999Z`,
        }
      : {}),
    ...(selectedEventType ? { eventType: selectedEventType } : {}),
    ...(selectedOutcome ? { outcome: selectedOutcome } : {}),
    ...(userId ? { userId } : actorEmail ? { email: actorEmail } : {}),
  };
  const auditQuery = useQuery(
    trpc.admin.auditEvents.list.queryOptions({
      page: currentPage,
      pageSize: PAGE_SIZE,
      ...listFilters,
      sort: sortingToAuditSort(sorting),
    }),
  );
  const events = auditQuery.data?.items ?? emptyAuditEvents;
  const subject = subjectQuery.trim();
  const visibleEvents = useMemo(
    () => events.filter((event) => matchesSubject(event, subject)),
    [events, subject],
  );
  // The marker repeats on every fixture row, so its meaning is stated once here instead.
  const hasFixtureRows = visibleEvents.some((event) => isFixtureEmail(event.actorEmail));
  const status = auditQuery.isPending
    ? "Loading audit events…"
    : auditQuery.error
      ? "Audit events could not be loaded."
      : subject
        ? `${visibleEvents.length} of the ${events.length} events on this page match “${subject}”. The saved file holds every match in the log.`
        : auditResultCountText(auditQuery.data?.total ?? 0, hasFilters);
  const exportHref = auditExportHref(listFilters, subject, sortingToAuditSort(sorting));
  const hasIdJagRows = visibleEvents.some((event) => event.eventType.startsWith("id_jag."));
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
            dateTime={getValue<string>()}
          >
            {zonedTimestamp.format(new Date(getValue<string>()))}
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
        cell: ({ getValue }) => {
          const eventType = getValue<string>();
          const label = auditEventCopy(eventType).label;
          const plainName = PLAIN_EVENT_NAMES[eventType];
          return (
            <div className="grid gap-0.5">
              <Text type="body">{plainName ?? label}</Text>
              <Text color="secondary" type="supporting">
                {plainName ? `${label} · ` : null}
                <code>{eventType}</code>
              </Text>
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
            <span className="inline-flex flex-wrap items-baseline gap-2">
              <OverflowFade title={actor}>{actor}</OverflowFade>
              {isFixtureEmail(row.original.actorEmail) ? <FixtureBadge /> : null}
            </span>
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
          const label = row.original.subjectLabel ?? row.original.subjectId;
          return label ? (
            <OverflowFade title={label}>
              <Text>{label}</Text>
            </OverflowFade>
          ) : (
            <Text color="secondary">None</Text>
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
      <div className="admin-audit-filters" aria-label="Audit log filters">
        <DateRangeInput
          hasClear
          isLabelHidden
          label="Occurred between"
          onChange={(range) =>
            void setTableQuery({
              from: range?.start ?? null,
              to: range?.end ?? null,
              page: 1,
            })
          }
          placeholder="From – to"
          value={dateRange}
          width={300}
        />
        <Selector
          hasClear
          isLabelHidden
          label="Event type"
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
        {!userId ? (
          <TextInput
            hasClear
            isLabelHidden
            label="User email"
            onChange={(value) => void setTableQuery({ actorEmail: value || null, page: 1 })}
            placeholder="User email contains…"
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
        <Link
          href={exportHref}
          label={userId ? "Save this user's audit rows as CSV" : "Save these audit rows as CSV"}
          className="underline"
        >
          Save CSV
        </Link>
      </div>
      {auditQuery.error ? (
        <Banner
          container="card"
          status="error"
          title={userId ? "Could not load user audit events" : "Could not load audit events"}
          description={auditQuery.error.message}
        />
      ) : null}
      {hasIdJagRows ? (
        <Text color="secondary" type="supporting">
          {ID_JAG_DEFINITION}
        </Text>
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
            example.com and signs them in through the development login provider.
          </Text>
        </div>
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
              name={userId ? "User audit events" : "Audit events"}
              status={
                <Text color="secondary" type="supporting">
                  {status}
                </Text>
              }
              style={{ minWidth: "100%", width: table.getTotalSize() }}
            >
              <ResizableTableHeader table={table} />
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    aria-label={`Show details for ${auditEventRowName(row.original)}`}
                    data-clickable="true"
                    onClick={(event) => {
                      if (isInteractiveTableTarget(event.target, event.currentTarget)) return;
                      setSelectedEvent(row.original);
                    }}
                  >
                    {row.getVisibleCells().map((cell, index) => (
                      <TableCell key={cell.id} style={{ width: cell.column.getSize() }}>
                        {index === 0 ? (
                          <TableRowAction
                            label={`Show details for ${auditEventRowName(row.original)}`}
                            onActivate={() => setSelectedEvent(row.original)}
                          >
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableRowAction>
                        ) : (
                          flexRender(cell.column.columnDef.cell, cell.getContext())
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
                {!auditQuery.isPending && table.getRowModel().rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">
                        {userId
                          ? "No audit events for this user match these filters."
                          : "No audit events match these filters."}
                      </Text>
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
        <div className="admin-table-footer">
          <Pagination
            label={userId ? "User audit event pages" : "Audit event pages"}
            onChange={(nextPage) => table.setPageIndex(nextPage - 1)}
            page={pagination.pageIndex + 1}
            pageSize={pagination.pageSize}
            totalItems={auditQuery.data?.total ?? 0}
            variant="count"
          />
        </div>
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
                title={auditEventName(selectedEvent.eventType)}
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
                    {JSON.stringify(selectedEvent, null, 2)}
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

function toDateRange(from: string, to: string): DateRange | null {
  return isoDatePattern.test(from) && isoDatePattern.test(to)
    ? ({ start: from, end: to } as DateRange)
    : null;
}

function sortingToAuditSort(sorting: SortingState) {
  return sorting[0]?.desc === false ? "occurredAt.asc" : "occurredAt.desc";
}

/** The same object rule the export applies, so a filtered view and its saved file agree. */
function matchesSubject(event: AuditRow, query: string): boolean {
  if (!query) return true;
  const needle = query.toLowerCase();
  return [event.subjectLabel, event.subjectId].some(
    (value) => typeof value === "string" && value.toLowerCase().includes(needle),
  );
}

/** The save link carries the list's own filter set, so the file holds the rows the table shows. */
function auditExportHref(filters: AuditListFilters, subject: string, sort: string): string {
  const params = new URLSearchParams({ sort });
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  if (subject) params.set("subject", subject);
  return `/admin/audit/export?${params.toString()}`;
}

function auditEventName(eventType: string): string {
  return PLAIN_EVENT_NAMES[eventType] ?? auditEventCopy(eventType).label;
}

function outcomeVariant(outcome: AuditEventDto["outcome"]): BadgeVariant {
  return outcome === "success" ? "success" : outcome === "denied" ? "warning" : "error";
}
