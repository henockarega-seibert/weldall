"use client";

import { useId, useMemo, useRef, useState } from "react";
import type { AnyFieldApi } from "@tanstack/react-form";
import type { ColumnDef, SortingState, Updater } from "@tanstack/react-table";
import { Card } from "@astryxdesign/core/Card";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Link } from "@astryxdesign/core/Link";
import { Layout, LayoutContent, LayoutFooter } from "@astryxdesign/core/Layout";
import { Pagination } from "@astryxdesign/core/Pagination";
import {
  TableBody,
  TableCell,
  TableContext,
  TableHeaderCell,
  TableRow,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { ManagementBadge } from "@/components/admin/management-badge";
import type { ScopeDto } from "@/server/admin/service";
import { formatDateTime } from "@/lib/format-date";
import { useTRPC } from "@/trpc/react";
import { HerocrumbsActions } from "../../_components/herocrumbs";
import { useOperationToast } from "../../_components/use-operation-toast";
import { assignmentScopeHref } from "../assignments/assignments-table";
import {
  isInteractiveTableTarget,
  OverflowFade,
  ResizableTable,
  ResizableTableHeader,
  rowHeaderStyle,
  tableResultCountText,
  TableRowAction,
} from "../resizable-table";
import { createSortingParser, resolveUpdater } from "../table-state";

const PAGE_SIZE = 200;

const sortingParser = createSortingParser(new Set(["key", "updatedAt"]), [
  { id: "key", desc: false },
]);
const emptyScopes: ScopeDto[] = [];

/**
 * One machine client that holds a scope. Only the name and the link target travel to the browser,
 * so the key material a machine client also carries stays on the server.
 */
export interface ScopeMachineHolder {
  id: string;
  name: string;
}

/** The machine clients that hold each scope, keyed by scope key; null when they could not be read. */
export type ScopeMachineHolders = Record<string, ScopeMachineHolder[]> | null;

/**
 * A system scope's description ships with the server and cannot be edited here, so the one that
 * reads as jargon is glossed at render time.
 * shortcut: this gloss is keyed by scope key and silently wins over the stored text; update it
 * when the server description changes.
 */
const plainWordsSystemDescriptions: Record<string, string> = {
  "weldall:subject-scopes-check":
    "Check the scopes a person holds on behalf of a downstream resource that is allowed to ask.",
};

function scopeDescription(scope: ScopeDto): string {
  const gloss = scope.isSystem ? plainWordsSystemDescriptions[scope.key] : undefined;
  return gloss ?? scope.description;
}

export function ScopesTable({ machineHolders = null }: { machineHolders?: ScopeMachineHolders }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [editingScope, setEditingScope] = useState<ScopeDto | null | undefined>(undefined);
  const [deletingScope, setDeletingScope] = useState<ScopeDto | null>(null);
  const [holdersScope, setHoldersScope] = useState<ScopeDto | null>(null);
  const [{ q, page, sort: sorting }, setTableQuery] = useQueryStates(
    {
      q: parseAsString.withDefault(""),
      page: parseAsInteger.withDefault(1),
      sort: sortingParser,
    },
    { history: "replace", shallow: true },
  );
  const sort = sortingToScopeSort(sorting);
  const scopesQuery = useQuery(
    trpc.admin.scopes.list.queryOptions({ page, pageSize: PAGE_SIZE, q, sort }),
  );
  const scopes = scopesQuery.data?.items ?? emptyScopes;
  const status = scopesQuery.isPending
    ? "Loading scopes…"
    : scopesQuery.error
      ? "Scopes could not be loaded."
      : tableResultCountText(scopesQuery.data?.total ?? 0, Boolean(q), {
          one: "scope",
          many: "scopes",
        });

  const columns = useMemo<ColumnDef<ScopeDto>[]>(
    () => [
      {
        accessorKey: "key",
        header: "Scope key",
        size: 380,
        minSize: 180,
        maxSize: 600,
        cell: ({ row, getValue }) => {
          const key = getValue<string>();
          return (
            <OverflowFade title={key}>
              <div className="flex w-max flex-nowrap items-center gap-2 whitespace-nowrap">
                <code className="text-sm">{key}</code>
                <ManagementBadge management={row.original.management} />
              </div>
            </OverflowFade>
          );
        },
      },
      {
        accessorKey: "isSystem",
        header: "Type",
        size: 140,
        minSize: 110,
        maxSize: 200,
        enableSorting: false,
        cell: ({ getValue }) => (getValue<boolean>() ? "System" : "Application"),
      },
      {
        accessorKey: "description",
        header: "Description",
        size: 600,
        minSize: 220,
        maxSize: 900,
        enableSorting: false,
        cell: ({ row }) => {
          const description = scopeDescription(row.original);
          return <OverflowFade title={description}>{description}</OverflowFade>;
        },
      },
      {
        id: "holders",
        header: "Held by",
        size: 160,
        minSize: 130,
        maxSize: 220,
        enableSorting: false,
        cell: ({ row }) => {
          const total = holderCount(row.original, machineHolders);
          return (
            <TableRowAction
              label={`Show the ${total.toLocaleString()} ${total === 1 ? "holder" : "holders"} of ${row.original.key}`}
              onActivate={() => setHoldersScope(row.original)}
            >
              <span className="tabular-nums">{total.toLocaleString()}</span>
            </TableRowAction>
          );
        },
      },
      {
        accessorKey: "updatedAt",
        header: "Updated",
        size: 260,
        minSize: 200,
        maxSize: 360,
        cell: ({ getValue }) => (
          <time className="whitespace-nowrap">{formatDateTime(getValue<string>())}</time>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        size: 130,
        minSize: 110,
        maxSize: 200,
        enableSorting: false,
        cell: ({ row }) =>
          row.original.isSystem ? (
            <Text color="secondary" size="sm">
              Not editable
            </Text>
          ) : (
            <Button
              label={`Delete ${row.original.key}`}
              onClick={() => setDeletingScope(row.original)}
              size="sm"
              variant="destructive"
            >
              Delete
            </Button>
          ),
      },
    ],
    [machineHolders, setDeletingScope],
  );

  // TanStack Table owns its internal row-model memoization.
  const table = useReactTable({
    data: scopes,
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
            label="Find scopes"
            onChange={(value) => void setTableQuery({ q: value || null, page: 1 })}
            placeholder="Find scopes…"
            size="lg"
            startIcon="search"
            value={q}
            width={260}
          />
          <Button label="Create scope" onClick={() => setEditingScope(null)} variant="primary" />
        </div>
      </HerocrumbsActions>

      <Text color="secondary" size="sm">
        {`Application scopes are created here and can be edited or deleted. System scopes ship with Weldall and cannot be changed.`}
      </Text>

      {scopesQuery.error ? (
        <Banner
          container="card"
          status="error"
          title="Could not load scopes"
          description={scopesQuery.error.message}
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
              name="Admin scopes"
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
                  const isEditable = !row.original.isSystem;
                  return (
                    // The row is named after the scope it holds. The verb that opens the editor
                    // belongs to the control that performs it, not to the row.
                    <TableRow
                      key={row.id}
                      aria-label={row.original.key}
                      data-clickable={isEditable ? "true" : undefined}
                      onClick={
                        isEditable
                          ? (event) => {
                              if (isInteractiveTableTarget(event.target, event.currentTarget))
                                return;
                              setEditingScope(row.original);
                            }
                          : undefined
                      }
                    >
                      {row.getVisibleCells().map((cell, index) => {
                        const content =
                          index === 0 && isEditable ? (
                            <TableRowAction
                              label={`Edit ${row.original.key}`}
                              onActivate={() => setEditingScope(row.original)}
                            >
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </TableRowAction>
                          ) : (
                            flexRender(cell.column.columnDef.cell, cell.getContext())
                          );
                        const style = { width: cell.column.getSize() };
                        return index === 0 ? (
                          <TableHeaderCell
                            key={cell.id}
                            aria-label={row.original.key}
                            scope="row"
                            style={{ ...style, ...rowHeaderStyle }}
                          >
                            {content}
                          </TableHeaderCell>
                        ) : (
                          <TableCell key={cell.id} style={style}>
                            {content}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })}
                {!scopesQuery.isPending && table.getRowModel().rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">
                        {q ? "No scopes match this search." : "No scopes have been created."}
                      </Text>
                    </TableCell>
                  </TableRow>
                ) : null}
                {scopesQuery.isPending ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">Loading scopes…</Text>
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </ResizableTable>
          </Card>
        </TableContext.Provider>
        <div className="admin-table-footer">
          <Pagination
            label="Scope pages"
            onChange={(nextPage) => void setTableQuery({ page: nextPage })}
            page={page}
            pageSize={PAGE_SIZE}
            totalItems={scopesQuery.data?.total ?? 0}
            variant="count"
          />
        </div>
      </div>

      {editingScope !== undefined ? (
        <ScopeDialog
          key={editingScope?.id ?? "new"}
          scope={editingScope}
          onClose={() => setEditingScope(undefined)}
          onDelete={setDeletingScope}
          onSaved={async () => {
            setEditingScope(undefined);
            await queryClient.invalidateQueries();
          }}
        />
      ) : null}
      <DeleteScopeDialog
        scope={deletingScope}
        onClose={() => setDeletingScope(null)}
        onDeleted={async () => {
          setDeletingScope(null);
          setEditingScope(undefined);
          await queryClient.invalidateQueries();
        }}
      />
      <ScopeHoldersDialog
        machines={holdersScope ? machineHoldersOf(holdersScope, machineHolders) : []}
        machinesUnreadable={machineHolders === null}
        onClose={() => setHoldersScope(null)}
        scope={holdersScope}
      />
    </>
  );
}

/** The machine clients that hold one scope, or none when the machine read failed. */
function machineHoldersOf(
  scope: ScopeDto,
  machineHolders: ScopeMachineHolders,
): readonly ScopeMachineHolder[] {
  return machineHolders?.[scope.key] ?? [];
}

/** The assignments that hold the scope plus the machine clients that hold it. */
function holderCount(scope: ScopeDto, machineHolders: ScopeMachineHolders): number {
  return scope.assignmentCount + machineHoldersOf(scope, machineHolders).length;
}

/**
 * The list a scope's holder count opens: the assignments that hold it, both kinds, and the machine
 * clients that hold it. The count and this list read the same two sources, so they cannot disagree.
 */
export function ScopeHoldersDialog({
  scope,
  machines,
  machinesUnreadable,
  onClose,
}: {
  scope: ScopeDto | null;
  machines: readonly ScopeMachineHolder[];
  machinesUnreadable: boolean;
  onClose: () => void;
}) {
  if (!scope) return null;
  const changeOpen = (open: boolean) => {
    if (!open) onClose();
  };
  const assignments = scope.assignmentCount;
  return (
    <Dialog
      isOpen
      onOpenChange={changeOpen}
      purpose="info"
      width="min(560px, calc(100vw - 32px))"
    >
      <Layout
        header={
          <DialogHeader
            hasDivider
            onOpenChange={changeOpen}
            subtitle="A scope is held by a scope assignment, a group assignment or a machine client."
            title={`Holders of ${scope.key}`}
          />
        }
        content={
          <LayoutContent>
            <div className="grid gap-4">
              <div className="grid gap-1">
                <Text weight="medium">
                  Scope assignments and group assignments ({assignments.toLocaleString()})
                </Text>
                <Text color="secondary" size="sm">
                  {assignments === 0
                    ? "No assignment holds it."
                    : "Both kinds of assignment count here, one per person or group."}
                </Text>
                <div className="flex gap-3">
                  <Link href={assignmentScopeHref(scope.key)} className="underline">
                    Scope assignments
                  </Link>
                  <Link href="/admin/group-assignments" className="underline">
                    Group assignments
                  </Link>
                </div>
              </div>
              <div className="grid gap-1">
                <Text weight="medium">
                  {machinesUnreadable ? "Machine clients" : `Machine clients (${machines.length})`}
                </Text>
                {machinesUnreadable ? (
                  <Text color="secondary" size="sm">
                    Machine clients could not be read, so the count leaves them out.
                  </Text>
                ) : machines.length === 0 ? (
                  <Text color="secondary" size="sm">
                    No machine client holds it.
                  </Text>
                ) : (
                  <div className="grid justify-items-start gap-1">
                    {machines.map((machine) => (
                      <Link
                        key={machine.id}
                        className="underline"
                        href={`/admin/machines/${machine.id}`}
                      >
                        {machine.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <Button label="Close" onClick={onClose} variant="secondary" />
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}

/** Exported for the render test: a create submit is single-flight and closes once. */
export function ScopeDialog({
  scope,
  onClose,
  onDelete,
  onSaved,
}: {
  scope: ScopeDto | null;
  onClose: () => void;
  onDelete: (scope: ScopeDto) => void;
  onSaved: () => Promise<void>;
}) {
  const trpc = useTRPC();
  const formId = useId();
  const operationToast = useOperationToast();
  // A ref, not the form's submitting state: two submits can arrive before React
  // re-renders the disabled button, and both would otherwise create a scope.
  const submitPending = useRef(false);
  const createMutation = useMutation(
    trpc.admin.scopes.create.mutationOptions({
      onSuccess: () => operationToast.success("Scope created", "scope-save"),
      onError: (error) => operationToast.error("Could not create scope", error, "scope-save"),
    }),
  );
  const updateMutation = useMutation(
    trpc.admin.scopes.update.mutationOptions({
      onSuccess: () => operationToast.success("Scope saved", "scope-save"),
      onError: (error) => operationToast.error("Could not save scope", error, "scope-save"),
    }),
  );
  const mutation = scope ? updateMutation : createMutation;
  const form = useForm({
    defaultValues: {
      key: scope?.key ?? "",
      description: scope?.description ?? "",
    },
    onSubmit: async ({ value }) => {
      if (submitPending.current) return;
      submitPending.current = true;
      try {
        if (scope) {
          await updateMutation.mutateAsync({
            id: scope.id,
            description: value.description.trim(),
            expectedVersion: scope.version,
          });
        } else {
          await createMutation.mutateAsync({
            key: value.key.trim(),
            description: value.description.trim(),
          });
        }
        await onSaved();
      } finally {
        submitPending.current = false;
      }
    },
  });
  const changeOpen = (open: boolean) => {
    if (!open && !mutation.isPending) onClose();
  };

  return (
    <Dialog isOpen onOpenChange={changeOpen} purpose="form" width="min(620px, calc(100vw - 32px))">
      <Layout
        header={
          <DialogHeader
            hasDivider
            onOpenChange={changeOpen}
            subtitle={
              scope
                ? "The key is immutable because assignments and API policies reference it."
                : "Create a globally unique permission. Resource registration remains separate."
            }
            title={scope ? "Edit scope" : "Create scope"}
          />
        }
        content={
          <LayoutContent>
            <form
              className="admin-dialog-form"
              id={formId}
              onSubmit={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void form.handleSubmit();
              }}
            >
              <FormLayout>
                <form.Field
                  name="key"
                  validators={{
                    onBlur: ({ value }) => validateScopeKey(value),
                    onChange: ({ value }) => validateScopeKey(value),
                    onSubmit: ({ value }) => validateScopeKey(value),
                  }}
                >
                  {(field) => (
                    <TextInput
                      isDisabled={Boolean(scope)}
                      isRequired
                      label="Scope key"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      placeholder="namespace:permission"
                      {...fieldStatusProps(field)}
                      value={String(field.state.value)}
                      width="100%"
                    />
                  )}
                </form.Field>
                <form.Field
                  name="description"
                  validators={{
                    onBlur: ({ value }) => validateDescription(value),
                    onSubmit: ({ value }) => validateDescription(value),
                  }}
                >
                  {(field) => (
                    <TextArea
                      isRequired
                      label="Description"
                      maxLength={500}
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      placeholder="What does this scope allow?"
                      rows={4}
                      {...fieldStatusProps(field)}
                      value={String(field.state.value)}
                    />
                  )}
                </form.Field>
              </FormLayout>
            </form>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <div className="flex items-center justify-end gap-2">
              {scope ? (
                <Button
                  className="mr-auto"
                  label="Delete scope"
                  onClick={() => onDelete(scope)}
                  type="button"
                  variant="destructive"
                />
              ) : null}
              <Button label="Cancel" onClick={onClose} type="button" variant="secondary" />
              <form.Subscribe selector={(state) => state.canSubmit}>
                {(canSubmit) => (
                  <Button
                    form={formId}
                    isDisabled={!canSubmit || mutation.isPending}
                    isLoading={mutation.isPending}
                    label={scope ? "Save scope" : "Create scope"}
                    type="submit"
                    variant="primary"
                  />
                )}
              </form.Subscribe>
            </div>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}

/**
 * The confirmation the delete dialog prints. It states what the delete takes away, and names the
 * assignments only when something holds the scope.
 */
export function deleteScopeDescription(scope: { assignmentCount: number; key: string }): string {
  const count = scope.assignmentCount.toLocaleString();
  const held =
    scope.assignmentCount === 0
      ? "No assignment holds it."
      : `This atomically removes it from ${count} assignment${scope.assignmentCount === 1 ? "" : "s"}.`;
  return `Delete ${scope.key}? ${held} This cannot be undone.`;
}

/** Exported for the render test: the confirm copy and the delete payload are the contract. */
export function DeleteScopeDialog({
  scope,
  onClose,
  onDeleted,
}: {
  scope: ScopeDto | null;
  onClose: () => void;
  onDeleted: () => Promise<void>;
}) {
  const trpc = useTRPC();
  const operationToast = useOperationToast();
  const mutation = useMutation(
    trpc.admin.scopes.delete.mutationOptions({
      onSuccess: () => {
        operationToast.success("Scope deleted", "scope-delete");
        void onDeleted();
      },
      onError: (error) => operationToast.error("Could not delete scope", error, "scope-delete"),
    }),
  );
  return (
    <AlertDialog
      actionLabel="Delete scope"
      description={scope ? deleteScopeDescription(scope) : "Delete this scope?"}
      isActionLoading={mutation.isPending}
      isOpen={Boolean(scope)}
      onAction={() => {
        if (scope) mutation.mutate({ id: scope.id, expectedVersion: scope.version });
      }}
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) {
          mutation.reset();
          onClose();
        }
      }}
      title="Delete scope?"
    />
  );
}

function sortingToScopeSort(sorting: SortingState) {
  const first = sorting[0] ?? { id: "key", desc: false };
  return `${first.id}.${first.desc ? "desc" : "asc"}` as
    "key.asc" | "key.desc" | "updatedAt.asc" | "updatedAt.desc";
}

function validateScopeKey(value: unknown): string | undefined {
  const key = String(value).trim();
  if (!key) return "Scope key is required.";
  if (!/^[a-z][a-z0-9._-]*:[a-z][a-z0-9._-]*$/.test(key)) {
    return "Use a lowercase namespace:permission key.";
  }
  return key.length <= 160 ? undefined : "Scope key must be 160 characters or less.";
}

function validateDescription(value: unknown): string | undefined {
  const description = String(value).trim();
  if (!description) return "Description is required.";
  return description.length <= 500 ? undefined : "Description must be 500 characters or less.";
}

function fieldStatusProps(field: AnyFieldApi) {
  const status = fieldStatus(field);
  return status ? { status } : {};
}

function fieldStatus(field: AnyFieldApi): { type: "error"; message: string } | undefined {
  const messages = field.state.meta.errors
    .map(errorMessage)
    .filter((message): message is string => Boolean(message));
  return field.state.meta.isValid || messages.length === 0
    ? undefined
    : { type: "error", message: messages.join(", ") };
}

function errorMessage(error: unknown): string | undefined {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return typeof error.message === "string" ? error.message : undefined;
  }
  return undefined;
}
