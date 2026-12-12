"use client";

import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef, SortingState, Updater } from "@tanstack/react-table";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { Pagination } from "@astryxdesign/core/Pagination";
import { Selector } from "@astryxdesign/core/Selector";
import { TableBody, TableCell, TableContext, TableRow } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { useQuery } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import type { SkillDto } from "@/server/admin/service";
import { useTRPC } from "@/trpc/react";
import { ManagementBadge } from "@/components/admin/management-badge";
import { dateTimeAttribute, formatDateTime } from "@/lib/format-date";
import { ColumnLegend, type ColumnLegendEntry } from "../connections/connections-table";
import { HerocrumbsActions } from "../../_components/herocrumbs";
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
const sortingParser = createSortingParser(new Set(["title", "updatedAt"]), [
  { id: "title", desc: false },
]);
const emptySkills: SkillDto[] = [];
type ResourceSkillSource = Extract<SkillDto["source"], { type: "resource" }>;
const catalogStatuses: Record<
  ResourceSkillSource["catalogState"],
  {
    icon: "success" | "warning" | "error" | "info";
    color: "success" | "warning" | "error" | "accent";
    label: string;
  }
> = {
  fresh: { icon: "success", color: "success", label: "Fresh" },
  stale: { icon: "warning", color: "warning", label: "Stale" },
  failed: { icon: "error", color: "error", label: "Failed" },
  expired: { icon: "error", color: "error", label: "Expired" },
  pending: { icon: "info", color: "accent", label: "Pending" },
  disabled: { icon: "info", color: "accent", label: "Disabled" },
};

/** One sentence per column, in the order the columns print. */
const skillsColumnLegend: readonly ColumnLegendEntry[] = [
  ["Title", "names the skill as its author wrote it; the title opens the skill."],
  ["Skill ID", "is the identifier Weldall uses for the skill wherever a client refers to it."],
  [
    "Source",
    "says where the skill is defined: Manual for one written here, or the name of the resource whose catalogue publishes it, which opens that resource; Overridden below it means Weldall holds an edit of the resource's copy.",
  ],
  [
    "Catalog status",
    "says whether the last read of the resource's catalogue left it Fresh, Stale, Failed, Expired, Pending or Disabled, and reads Not applicable on a manual skill.",
  ],
  [
    "Required scopes",
    "names the scopes a client must hold before it can load the skill, and marks one this deployment does not define.",
  ],
  [
    "Visibility",
    "says what a client without the required scopes gets: Default lists the skill anyway, Hidden if unallowed leaves it out.",
  ],
  ["Updated", "names when the skill last changed."],
];

export function SkillsTable() {
  const router = useRouter();
  const trpc = useTRPC();
  const [{ q, source, page, sort: sorting }, setTableQuery] = useQueryStates(
    {
      q: parseAsString.withDefault(""),
      source: parseAsString.withDefault(""),
      page: parseAsInteger.withDefault(1),
      sort: sortingParser,
    },
    { history: "replace", shallow: true },
  );
  const skillsQuery = useQuery(
    trpc.admin.skills.list.queryOptions({
      page,
      pageSize: PAGE_SIZE,
      q,
      ...(source ? { source } : {}),
      sort: sortingToSkillSort(sorting),
    }),
  );
  const sourcesQuery = useQuery(trpc.admin.skills.sources.queryOptions());
  const sourceOptions = useMemo(
    () => [
      { value: "manual", label: "Manual" },
      ...(sourcesQuery.data ?? []).map((resource) => ({
        value: resource.id,
        label: resource.name,
      })),
    ],
    [sourcesQuery.data],
  );
  const changeSource = useCallback(
    async (value: string | null) => {
      await setTableQuery({ source: value, page: 1 });
    },
    [setTableQuery],
  );
  const skills = skillsQuery.data?.items ?? emptySkills;
  // listSkills counts every skill row the registry holds, which is the same inventory the /skills
  // band reports as "N skills"; the band splits that N into available and locked for its viewer.
  const status = skillsQuery.isPending
    ? "Loading skills…"
    : skillsQuery.error
      ? "Skills could not be loaded."
      : tableResultCountText(skillsQuery.data?.total ?? 0, Boolean(q || source), {
          one: "skill",
          many: "skills",
        });
  const columns = useMemo<ColumnDef<SkillDto>[]>(
    () => [
      {
        accessorKey: "title",
        header: "Title",
        size: 220,
        minSize: 160,
        maxSize: 420,
        cell: ({ getValue }) => {
          const title = getValue<string>();
          return <OverflowFade title={title}>{title}</OverflowFade>;
        },
      },
      {
        accessorKey: "slug",
        header: "Skill ID",
        size: 180,
        minSize: 140,
        maxSize: 360,
        enableSorting: false,
        cell: ({ getValue }) => {
          const slug = getValue<string>();
          return (
            <OverflowFade title={slug}>
              <code className="whitespace-nowrap text-sm">{slug}</code>
            </OverflowFade>
          );
        },
      },
      {
        id: "source",
        header: "Source",
        size: 200,
        minSize: 160,
        maxSize: 380,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="grid justify-items-start gap-1">
            {row.original.source.type === "manual" ? (
              <HStack gap={2} vAlign="center">
                <Text type="body">Manual</Text>
                <ManagementBadge management={row.original.management} />
              </HStack>
            ) : (
              <div onClick={(event) => event.stopPropagation()}>
                <Button
                  href={`/admin/resources/${row.original.source.resourceId}`}
                  label={row.original.source.name}
                  size="sm"
                  variant="ghost"
                />
              </div>
            )}
            {row.original.overridden ? <Text color="secondary">Overridden</Text> : null}
          </div>
        ),
      },
      {
        id: "catalogStatus",
        header: "Catalog status",
        size: 180,
        minSize: 150,
        maxSize: 280,
        enableSorting: false,
        cell: ({ row }) => {
          if (row.original.source.type === "manual") {
            return <Text color="secondary">Not applicable</Text>;
          }
          const status = catalogStatuses[row.original.source.catalogState];
          return (
            <HStack gap={2} vAlign="center">
              <Text type="body">{status.label}</Text>
              <Icon icon={status.icon} color={status.color} size="sm" />
            </HStack>
          );
        },
      },
      {
        accessorKey: "requiredScopes",
        header: "Required scopes",
        size: 220,
        minSize: 170,
        maxSize: 520,
        enableSorting: false,
        cell: ({ getValue, row }) => {
          const scopes = getValue<string[]>();
          if (!scopes.length) return "None";
          return (
            <OverflowFade title={scopes.join(", ")}>
              <div className="flex w-max flex-nowrap gap-3 whitespace-nowrap">
                {scopes.map((scope) => {
                  const warning = row.original.scopeWarnings.find(
                    (candidate) => candidate === `Unknown scope: ${scope}`,
                  );
                  return (
                    <HStack key={scope} gap={1} vAlign="center">
                      <code className="text-sm">{scope}</code>
                      {warning ? (
                        <Tooltip content={warning} hasHoverIndication={false}>
                          <span aria-label={warning} className="inline-flex" tabIndex={0}>
                            <Icon color="warning" icon="warning" size="sm" />
                          </span>
                        </Tooltip>
                      ) : null}
                    </HStack>
                  );
                })}
              </div>
            </OverflowFade>
          );
        },
      },
      {
        accessorKey: "visibility",
        header: "Visibility",
        size: 170,
        minSize: 140,
        maxSize: 260,
        enableSorting: false,
        cell: ({ getValue }) => {
          const visibility = getValue<SkillDto["visibility"]>();
          return (
            <Badge
              label={visibility === "HIDDEN_IF_UNALLOWED" ? "Hidden if unallowed" : "Default"}
              variant={visibility === "HIDDEN_IF_UNALLOWED" ? "purple" : "neutral"}
            />
          );
        },
      },
      {
        accessorKey: "updatedAt",
        header: "Updated",
        size: 230,
        minSize: 210,
        maxSize: 360,
        cell: ({ getValue }) => {
          const updatedAt = getValue<string>();
          return (
            <time className="whitespace-nowrap" dateTime={dateTimeAttribute(updatedAt)}>
              {formatDateTime(updatedAt)}
            </time>
          );
        },
      },
    ],
    [],
  );
  const table = useReactTable({
    data: skills,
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
      <HerocrumbsActions>
        <div className="admin-table-action-row">
          <TextInput
            hasClear
            isLabelHidden
            label="Find skills"
            onChange={(value) => void setTableQuery({ q: value || null, page: 1 })}
            placeholder="Find skills…"
            size="lg"
            startIcon="search"
            value={q}
            width={260}
          />
          <Selector
            hasClear
            isLabelHidden
            changeAction={changeSource}
            label="Source"
            options={sourceOptions}
            placeholder="All sources"
            value={source || null}
            width={220}
          />
          <Button href="/admin/skills/new" label="Create skill" variant="primary" />
        </div>
      </HerocrumbsActions>

      {skillsQuery.error ? (
        <Banner
          container="card"
          status="error"
          title="Could not load skills"
          description={skillsQuery.error.message}
        />
      ) : null}
      {sourcesQuery.error ? (
        <Banner
          container="card"
          status="error"
          title="Could not load skill sources"
          description={sourcesQuery.error.message}
        />
      ) : null}

      <ColumnLegend entries={skillsColumnLegend} />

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
              name="Skills table"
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
                  const href = `/admin/skills/${row.original.id}`;
                  return (
                    <TableRow
                      key={row.id}
                      aria-label={`Open ${row.original.title}`}
                      data-clickable="true"
                      onClick={(event) => {
                        if (isInteractiveTableTarget(event.target, event.currentTarget)) return;
                        router.push(href);
                      }}
                    >
                      {row.getVisibleCells().map((cell, index) => (
                        <TableCell key={cell.id} style={{ width: cell.column.getSize() }}>
                          {index === 0 ? (
                            <TableRowAction href={href} label={`Open ${row.original.title}`}>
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
                {!skillsQuery.isPending && table.getRowModel().rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">
                        {q || source
                          ? "No skills match these filters."
                          : "No skills have been created."}
                      </Text>
                    </TableCell>
                  </TableRow>
                ) : null}
                {skillsQuery.isPending ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">Loading skills…</Text>
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </ResizableTable>
          </Card>
        </TableContext.Provider>
        <div className="admin-table-footer">
          <Pagination
            label="Skill pages"
            onChange={(nextPage) => void setTableQuery({ page: nextPage })}
            page={page}
            pageSize={PAGE_SIZE}
            totalItems={skillsQuery.data?.total ?? 0}
            variant="count"
          />
        </div>
      </div>
    </>
  );
}

function sortingToSkillSort(sorting: SortingState) {
  const first = sorting[0] ?? { id: "title", desc: false };
  return `${first.id}.${first.desc ? "desc" : "asc"}` as
    "title.asc" | "title.desc" | "updatedAt.asc" | "updatedAt.desc";
}
