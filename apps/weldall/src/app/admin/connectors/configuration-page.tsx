"use client";

import { useId, useMemo, useState } from "react";
import type { AnyFieldApi } from "@tanstack/react-form";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import { Card } from "@astryxdesign/core/Card";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Layout, LayoutContent, LayoutFooter } from "@astryxdesign/core/Layout";
import { MultiSelector } from "@astryxdesign/core/MultiSelector";
import { EnvelopeProviderField } from "./envelope-provider-field";
import { ConnectorDialog } from "./provider-dialog";
import { Switch } from "@astryxdesign/core/Switch";
import {
  TableBody,
  TableCell,
  TableContext,
  TableHeaderCell,
  TableRow,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import type { ConnectorConfigInput } from "@/server/connectors/contracts";
import { canAccessConnector } from "@/server/connectors/access";
import type { listManagedConnectorConfiguration } from "@/server/connectors/configuration";
import type { listScopeOptions } from "@/server/admin/service";
import { scopeCatalog } from "@/server/connectors/providers/google/setup";
import { scopeCatalog as atlassianScopeCatalog } from "@/server/connectors/providers/atlassian/config";
import { scopeCatalog as microsoftScopeCatalog } from "@/server/connectors/providers/microsoft/setup";
import { ATLASSIAN_MCP_SCOPES } from "@weldall/sdk/mcp";
import { useTRPC } from "@/trpc/react";
import { StatusBadge } from "../../_components/status-badge";
import type { StatusInput } from "../../_components/status-badge-state";
import { HerocrumbsActions } from "../../_components/herocrumbs";
import { useOperationToast } from "../../_components/use-operation-toast";
import {
  isInteractiveTableTarget,
  OverflowFade,
  ResizableTable,
  ResizableTableHeader,
  tableResultCountText,
  TableRowAction,
} from "../resizable-table";
import {
  ColumnLegend,
  connectorAndConnection,
  type ColumnLegendEntry,
} from "../connections/connections-table";

type Configuration = Awaited<ReturnType<typeof listManagedConnectorConfiguration>>;
/** `audienceHolders` is stated only when the configuration payload counts the holders. */
type ConnectorRow = Configuration["connectors"][number] & { audienceHolders?: number };
type ScopeOption = Awaited<ReturnType<typeof listScopeOptions>>[number];
type ConnectorAction = { connector: ConnectorRow };
const emptyConnectors: ConnectorRow[] = [];
/** Stated once here and once on /admin/connections; keep both pages in step. */
const storageModel =
  "Weldall encrypts every connection credential at rest and keeps the wrapping key outside the database: Local environment key wraps it with the deployment's WELDALL_CONNECTOR_KEK variable, OpenBao wraps it with one Transit key per connector, and Weldall rotates neither.";

/** One sentence per column, in the order the columns print. */
const connectorColumnLegend: readonly ColumnLegendEntry[] = [
  ["Connector", "names the provider integration and the name an administrator gave it."],
  ["ID", "names the stable key that URLs, IaC and the CLI select the connector by."],
  ["Capabilities", "names what the integration can do."],
  [
    "Scopes it can request",
    "names what this connector may ask the provider for; /admin/connections names what each account requested beside what the provider granted, and marks the difference.",
  ],
  [
    "Audience",
    "names who may create a connection through it: everyone signed in, or anyone holding every scope it requires, in the same words /connectors prints.",
  ],
  [
    "Envelope provider",
    "names the key that wraps the credentials its connections store: the local environment key or OpenBao.",
  ],
  [
    "Client secret",
    "names whether one is stored; a client secret is write-only and is never shown again.",
  ],
  ["Status", "names whether the connector is switched on, and why not when it is off."],
];

/** What a connector that stores no client secret is short of, and the step that fills it. */
const missingSecretRemedy = "No client secret is stored. Add it in Edit connector.";

/** The docs section that names the deployment keys a stored credential is wrapped with. */
const credentialEncryptionDocsUrl = "https://docs.weldall.ai/connectors/#credential-encryption";

/** Names each scope a provider allows, keeping ids the provider catalog does not describe. */
function allowedScopeLabels(config: ConnectorRow["config"]): string[] {
  const labels = new Map<string, string>();
  if (config.type === "google") {
    for (const scope of scopeCatalog) labels.set(scope.id, scope.label);
  } else if (config.type === "microsoft") {
    for (const scope of microsoftScopeCatalog) labels.set(scope.id, scope.label);
  } else if (config.type === "atlassian") {
    for (const scope of atlassianScopeCatalog)
      labels.set(scope.id, scope.mode === "granular" ? `${scope.id} (granular)` : scope.label);
  } else {
    for (const scope of ATLASSIAN_MCP_SCOPES) labels.set(scope, scope);
  }
  return config.provider.allowedScopes.map((id) => labels.get(id) ?? id);
}

/** An authenticated caller who holds no Weldall scope: the "everyone signed in" baseline. */
const noScopes = { scopeKeys: [] };

/** The relational shape canAccessConnector reads, rebuilt from the payload's scope keys. */
function requiredScopePolicy(requiredScopes: readonly string[]) {
  return { requiredScopes: requiredScopes.map((key) => ({ scope: { key } })) };
}

/**
 * Who may create a connection through a connector, and why one is off. The sentence is not a
 * second rule: it reports the verdict of canAccessConnector, the predicate startConnection
 * enforces, for a caller holding no Weldall scope. Stated once here and once on /connectors,
 * because a server page cannot call a function that lives in a client module; both call that
 * predicate, and connectors-permissions.test.tsx pins them to it. G20: the holder count is stated
 * only when the payload carries one, so the public copy is this sentence without the count.
 */
export function connectorAudience({
  requiredScopes,
  holders,
}: {
  requiredScopes: readonly string[];
  holders?: number | undefined;
}): string {
  const openToEveryone = canAccessConnector({
    connector: requiredScopePolicy(requiredScopes),
    actor: noScopes,
  });
  const audience = openToEveryone
    ? "Everyone signed in"
    : `Anyone holding ${requiredScopes.join(", ")} can use it`;
  // The count qualifies a required set; an ungated connector has no set to count.
  if (openToEveryone || typeof holders !== "number") return audience;
  return `${audience} (${holders.toLocaleString()} ${holders === 1 ? "person" : "people"})`;
}

/**
 * The cause belongs in the row, so Disabled never stands alone. A provider that needs no client
 * secret was switched off; naming a missing secret there would state a cause that does not apply.
 */
export function connectorStatus({
  enabled,
  secretConfigured,
  secretRequired,
}: {
  enabled: boolean;
  secretConfigured: boolean;
  secretRequired: boolean;
}): StatusInput {
  if (enabled) return { state: "enabled" };
  return {
    state: "disabled",
    reason:
      !secretRequired || secretConfigured
        ? "Switched off by an administrator."
        : "No client secret is stored.",
  };
}

/**
 * What a connector delete takes away, in one sentence. The delete dialog prints it for the connector
 * it deletes, so the consequence is stated before the action runs.
 */
export const deleteConnectorConsequence =
  "removes its connections, configuration, authorization attempts and stored credentials from Weldall, but does not revoke provider access. Ask owners to disconnect first, or remove the OAuth application in your provider's administration console. This may affect other users and applications sharing the OAuth client; existing tokens may remain valid according to the provider's policies. In-flight requests may still finish. This cannot be undone.";

/** The confirmation the delete dialog prints for the connector it deletes. */
export function deleteConnectorDescription(name: string): string {
  return `Delete ${name}? It ${deleteConnectorConsequence}`;
}

/** The connector delete confirmation, in the shape the resource delete dialog uses. */
export function DeleteConnectorDialog({
  connector,
  isPending,
  onCancel,
  onConfirm,
}: {
  // Only the name is printed, so the dialog takes what it reads.
  connector: { config: { name: string } } | null;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog
      actionLabel="Delete connector"
      description={
        connector ? deleteConnectorDescription(connector.config.name) : "Delete this connector?"
      }
      isActionLoading={isPending}
      isOpen={connector !== null}
      onAction={onConfirm}
      onOpenChange={(open) => {
        if (!open && !isPending) onCancel();
      }}
      title="Delete connector?"
    />
  );
}

/** Coordinates connector administration, filtering, editing, and lifecycle mutations. */
export function ManagedConfiguration() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const operationToast = useOperationToast();
  const configurationQuery = useQuery(trpc.admin.managed.configuration.queryOptions());
  const scopeOptionsQuery = useQuery(trpc.admin.scopes.options.queryOptions());
  const [editingConnector, setEditingConnector] = useState<ConnectorRow | null | undefined>();
  const [action, setAction] = useState<ConnectorAction | null>(null);
  const [sorting, setSorting] = useState<SortingState>([{ id: "name", desc: false }]);
  const connectors = configurationQuery.data?.connectors ?? emptyConnectors;
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: trpc.admin.managed.configuration.queryKey() });
  };
  const deleteMutation = useMutation(
    trpc.admin.managed.deleteConnector.mutationOptions({
      onSuccess: async () => {
        setAction(null);
        operationToast.success("Connector deleted", "connector-delete");
        await Promise.all([
          refresh(),
          queryClient.invalidateQueries({ queryKey: trpc.admin.managed.connections.queryKey() }),
          queryClient.invalidateQueries({ queryKey: trpc.admin.managed.connection.queryKey() }),
        ]);
      },
      onError: (error) =>
        operationToast.error("Could not delete connector", error, "connector-delete"),
    }),
  );
  const columns = useMemo<ColumnDef<ConnectorRow>[]>(
    () => [
      {
        id: "name",
        accessorFn: (row) => row.config.name,
        header: "Connector",
        size: 300,
        minSize: 180,
        maxSize: 440,
        cell: ({ getValue }) => (
          <OverflowFade title={getValue<string>()}>
            <span className="whitespace-nowrap">{getValue<string>()}</span>
          </OverflowFade>
        ),
      },
      {
        id: "key",
        accessorFn: (row) => row.config.key,
        header: "ID",
        size: 240,
        minSize: 110,
        maxSize: 300,
        enableSorting: false,
        cell: ({ getValue }) => (
          <OverflowFade title={getValue<string>()}>
            <code className="whitespace-nowrap text-sm">{getValue<string>()}</code>
          </OverflowFade>
        ),
      },
      {
        id: "capabilities",
        accessorFn: (row) => row.capabilities.join(", "),
        header: "Capabilities",
        size: 140,
        cell: ({ getValue }) => <Badge label={getValue<string>()} variant="neutral" />,
      },
      {
        id: "scopes",
        accessorFn: (row) => allowedScopeLabels(row.config),
        header: "Scopes it can request",
        size: 320,
        minSize: 200,
        maxSize: 460,
        cell: ({ getValue }) => {
          const labels = getValue<string[]>();
          if (!labels.length) return <Text color="secondary">None allowed</Text>;
          return (
            <div className="flex flex-wrap gap-1">
              {labels.map((label) => (
                <Badge key={label} label={label} variant="neutral" />
              ))}
            </div>
          );
        },
      },
      {
        id: "audience",
        accessorFn: (row) =>
          connectorAudience({
            requiredScopes: row.config.requiredScopes,
            holders: row.audienceHolders,
          }),
        header: "Audience",
        size: 260,
        minSize: 170,
        maxSize: 380,
        cell: ({ getValue }) => (
          <OverflowFade title={getValue<string>()}>{getValue<string>()}</OverflowFade>
        ),
      },
      {
        id: "envelopeProvider",
        accessorFn: (row) =>
          row.config.envelopeProvider === "OPENBAO" ? "OpenBao" : "Local environment key",
        header: "Envelope provider",
        size: 220,
        minSize: 150,
        maxSize: 320,
        cell: ({ getValue }) => (
          <code className="whitespace-nowrap text-sm">{getValue<string>()}</code>
        ),
      },
      {
        id: "secret",
        accessorFn: (row) => row.secretConfigured,
        header: "Client secret",
        size: 150,
        minSize: 120,
        maxSize: 200,
        cell: ({ row, getValue }) => (
          <Badge
            label={
              row.original.config.type === "atlassian-mcp"
                ? "Not required"
                : getValue<boolean>()
                  ? "Configured"
                  : "Missing"
            }
            variant={
              row.original.config.type === "atlassian-mcp" || getValue<boolean>()
                ? "neutral"
                : "warning"
            }
          />
        ),
      },
      {
        id: "enabled",
        accessorFn: (row) => row.config.enabled,
        header: "Status",
        size: 240,
        minSize: 180,
        maxSize: 380,
        cell: ({ row }) => {
          const secretRequired = row.original.config.type !== "atlassian-mcp";
          return (
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1">
                <StatusBadge
                  {...connectorStatus({
                    enabled: row.original.config.enabled,
                    secretConfigured: row.original.secretConfigured,
                    secretRequired,
                  })}
                />
                {row.original.managed ? <Badge label="IaC" variant="purple" /> : null}
              </div>
              {/* A row short of its secret is the one state with no control to act on, so it
                  carries the cause, the step that fills it, and the key behind it. */}
              {secretRequired && !row.original.secretConfigured ? (
                <>
                  <Text color="secondary" type="supporting">
                    {missingSecretRemedy}
                  </Text>
                  <a
                    className="underline"
                    href={credentialEncryptionDocsUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Set the deployment encryption key
                  </a>
                </>
              ) : null}
            </div>
          );
        },
      },
    ],
    [],
  );
  const table = useReactTable({
    data: connectors,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    columnResizeMode: "onChange",
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <>
      <HerocrumbsActions>
        <div className="admin-table-action-row">
          <Button
            isDisabled={scopeOptionsQuery.isPending || scopeOptionsQuery.isError}
            label="Add connector"
            onClick={() => setEditingConnector(null)}
            variant="primary"
          />
        </div>
      </HerocrumbsActions>
      <ColumnLegend entries={connectorColumnLegend} summary={`: ${connectorAndConnection}`}>
        <Text color="secondary">{storageModel}</Text>
      </ColumnLegend>
      {configurationQuery.error ? (
        <Banner
          container="card"
          status="error"
          title="Could not load connectors"
          description={configurationQuery.error.message}
        />
      ) : null}
      {scopeOptionsQuery.error ? (
        <Banner
          container="card"
          status="error"
          title="Could not load scopes"
          description={scopeOptionsQuery.error.message}
        />
      ) : null}
      <ManagedTable
        label="Connectors table"
        table={table}
        columns={columns}
        isPending={configurationQuery.isPending}
        empty="No connectors have been configured."
        status={
          configurationQuery.isPending
            ? "Loading connectors…"
            : tableResultCountText(connectors.length, false, {
                one: "connector",
                many: "connectors",
              })
        }
        onEdit={setEditingConnector}
      />
      {editingConnector !== undefined ? (
        <ConnectorDialog
          googleDialog={GoogleConnectorDialog}
          key={editingConnector?.id ?? "new"}
          connector={editingConnector}
          scopeOptions={scopeOptionsQuery.data ?? []}
          onClose={() => setEditingConnector(undefined)}
          onDelete={(connector) => {
            setEditingConnector(undefined);
            setAction({ connector });
          }}
          onSaved={async () => {
            setEditingConnector(undefined);
            await refresh();
          }}
        />
      ) : null}
      <DeleteConnectorDialog
        connector={action?.connector ?? null}
        isPending={deleteMutation.isPending}
        onCancel={() => setAction(null)}
        onConfirm={() => {
          if (!action) return;
          deleteMutation.mutate({ id: action.connector.id, version: action.connector.version });
        }}
      />
    </>
  );
}

/**
 * A body row's first cell names the row, so it is a row header. The header's own
 * look and its no-wrap are taken off it, so it reads and wraps like the cells beside it.
 */
const rowHeaderStyle = {
  color: "inherit",
  fontWeight: "inherit",
  overflowWrap: "break-word",
  whiteSpace: "normal",
} as const;

/** Renders managed connectors in the shared sortable admin-table layout. */
function ManagedTable({
  label,
  table,
  columns,
  isPending,
  empty,
  status,
  onEdit,
}: {
  label: string;
  table: ReturnType<typeof useReactTable<ConnectorRow>>;
  columns: ColumnDef<ConnectorRow>[];
  isPending: boolean;
  empty: string;
  status: string;
  onEdit: (row: ConnectorRow) => void;
}) {
  return (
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
          name={label}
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
                aria-label={`Edit ${row.original.config.name}`}
                data-clickable="true"
                onClick={(event) => {
                  if (!isInteractiveTableTarget(event.target, event.currentTarget))
                    onEdit(row.original);
                }}
              >
                {row.getVisibleCells().map((cell, index) => {
                  const content =
                    index === 0 ? (
                      <TableRowAction
                        label={`Edit ${row.original.config.name}`}
                        onActivate={() => onEdit(row.original)}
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
            ))}
            {!isPending && table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length}>
                  <Text color="secondary">{empty}</Text>
                </TableCell>
              </TableRow>
            ) : null}
            {isPending ? (
              <TableRow>
                <TableCell colSpan={columns.length}>
                  <Text color="secondary">Loading connectors…</Text>
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </ResizableTable>
      </Card>
    </TableContext.Provider>
  );
}

/** Collects and validates connector configuration before the admin mutation is submitted. */
export function GoogleConnectorDialog({
  connector,
  scopeOptions,
  onClose,
  onDelete,
  onSaved,
}: {
  connector:
    | (Omit<ConnectorRow, "config"> & {
        config: Extract<ConnectorRow["config"], { type: "google" }>;
      })
    | null;
  scopeOptions: ScopeOption[];
  onClose: () => void;
  onDelete: (connector: ConnectorRow) => void;
  onSaved: () => Promise<void>;
}) {
  const trpc = useTRPC();
  const formId = useId();
  const operationToast = useOperationToast();
  const saveMutation = useMutation(
    trpc.admin.managed.saveConnector.mutationOptions({
      onSuccess: () =>
        operationToast.success(
          connector ? "Connector saved" : "Connector created",
          "connector-save",
        ),
      onError: (error) => operationToast.error("Could not save connector", error, "connector-save"),
    }),
  );
  const config = connector?.config;
  const form = useForm({
    defaultValues: {
      key: config?.key ?? "",
      name: config?.name ?? "",
      clientId: config?.provider.clientId ?? "",
      clientSecret: "",
      envelopeProvider: config?.envelopeProvider ?? ("LOCAL_ENV" as const),
      requiredScopes: [...(config?.requiredScopes ?? [])] as string[],
      allowedScopes: config?.provider.allowedScopes ?? [],
      defaultScopes: config?.provider.defaultScopes ?? [],
      enabled: config?.enabled ?? false,
    },
    onSubmit: async ({ value }) => {
      const { clientSecret, clientId, allowedScopes, defaultScopes, ...configuration } = value;
      await saveMutation.mutateAsync({
        ...(connector ? { id: connector.id } : {}),
        version: connector?.version ?? null,
        config: {
          ...configuration,
          type: "google",
          provider: { clientId, allowedScopes, defaultScopes },
        } satisfies ConnectorConfigInput,
        ...(clientSecret ? { providerSecrets: { clientSecret } } : {}),
      });
      await onSaved();
    },
  });
  const busy = saveMutation.isPending;
  const changeOpen = (open: boolean) => {
    if (!open && !busy) onClose();
  };

  return (
    <Dialog isOpen onOpenChange={changeOpen} purpose="form" width="min(760px, calc(100vw - 32px))">
      <Layout
        header={
          <DialogHeader
            hasDivider
            onOpenChange={changeOpen}
            subtitle="Google OAuth configuration, scope policy, and encryption binding."
            title={connector ? "Edit connector" : "Add connector"}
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
                    onBlur: ({ value }) => validateIdentity({ value, label: "Connector key" }),
                    onChange: ({ value }) => validateIdentity({ value, label: "Connector key" }),
                    onSubmit: ({ value }) => validateIdentity({ value, label: "Connector key" }),
                  }}
                >
                  {(field) => (
                    <TextInput
                      isDisabled={Boolean(connector)}
                      isRequired
                      label="Connector key"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      placeholder="google-workspace"
                      {...getFieldStatusProps(field)}
                      value={field.state.value}
                      width="100%"
                    />
                  )}
                </form.Field>
                <form.Field
                  name="name"
                  validators={{
                    onBlur: ({ value }) => validateName(value),
                    onSubmit: ({ value }) => validateName(value),
                  }}
                >
                  {(field) => (
                    <TextInput
                      isRequired
                      label="Name"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      placeholder="Company Google Workspace"
                      {...getFieldStatusProps(field)}
                      value={field.state.value}
                      width="100%"
                    />
                  )}
                </form.Field>
                <form.Field
                  name="clientId"
                  validators={{
                    onBlur: ({ value }) =>
                      validateRequired({ value, label: "OAuth client ID", max: 500 }),
                    onSubmit: ({ value }) =>
                      validateRequired({ value, label: "OAuth client ID", max: 500 }),
                  }}
                >
                  {(field) => (
                    <TextInput
                      isRequired
                      label="OAuth client ID"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      placeholder="123456.apps.googleusercontent.com"
                      {...getFieldStatusProps(field)}
                      value={field.state.value}
                      width="100%"
                    />
                  )}
                </form.Field>
                <form.Subscribe
                  selector={(state) => [state.values.clientId, state.values.enabled] as const}
                >
                  {([clientId, enabled]) => {
                    const keepsExistingSecret = Boolean(
                      connector?.secretConfigured && clientId === config?.provider.clientId,
                    );
                    const requiresSecret =
                      !keepsExistingSecret && (enabled || Boolean(connector?.secretConfigured));
                    const validateSecret = ({ value }: { value: string }) =>
                      value || requiresSecret
                        ? validateRequired({ value, label: "Client secret", max: 10_000 })
                        : undefined;
                    return (
                      <form.Field
                        name="clientSecret"
                        validators={{ onChange: validateSecret, onSubmit: validateSecret }}
                      >
                        {(field) => (
                          <TextInput
                            isRequired={requiresSecret}
                            description="Optional for disabled drafts. Provisioning does not enable the connector; IaC manages public configuration only."
                            label="Client secret"
                            type="password"
                            placeholder={
                              keepsExistingSecret
                                ? "Leave empty to keep the existing secret"
                                : "Enter the OAuth client secret"
                            }
                            onBlur={field.handleBlur}
                            onChange={field.handleChange}
                            {...getFieldStatusProps(field)}
                            value={field.state.value}
                            width="100%"
                          />
                        )}
                      </form.Field>
                    );
                  }}
                </form.Subscribe>
                <form.Field name="envelopeProvider">
                  {(field) => (
                    <EnvelopeProviderField
                      existing={Boolean(connector)}
                      value={field.state.value}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="requiredScopes">
                  {(field) => (
                    <div className="space-y-2">
                      <MultiSelector
                        hasClear
                        hasSearch
                        hasSelectAll
                        label="Required Weldall scopes"
                        onChange={field.handleChange}
                        options={scopeOptions.map((scope) => ({
                          value: scope.key,
                          label: scope.key,
                        }))}
                        placeholder="Available to all users"
                        searchPlaceholder="Find scopes…"
                        triggerDisplay="badges"
                        value={field.state.value}
                        width="100%"
                      />
                      <Text color="secondary">
                        Users must hold every selected scope to create or use connections. Leave
                        empty to allow every authenticated user.
                      </Text>
                    </div>
                  )}
                </form.Field>
                <form.Subscribe selector={(state) => state.values.allowedScopes}>
                  {(allowedScopes) => {
                    const allowedScopeOptions = scopeCatalog
                      .filter((scope) => !scope.required)
                      .map((scope) => ({
                        value: scope.id,
                        label: `${scope.group}: ${scope.label}`,
                      }));
                    const defaultScopeOptions = allowedScopeOptions.filter((option) =>
                      allowedScopes.includes(option.value),
                    );
                    return (
                      <>
                        <form.Field
                          name="allowedScopes"
                          validators={{
                            onChange: ({ value }) =>
                              value.length ? undefined : "Allow at least one scope.",
                            onSubmit: ({ value }) =>
                              value.length ? undefined : "Allow at least one scope.",
                          }}
                        >
                          {(field) => (
                            <MultiSelector
                              hasSearch
                              label="Allowed scopes"
                              onChange={(values) => {
                                field.handleChange(values);
                                form.setFieldValue(
                                  "defaultScopes",
                                  form.state.values.defaultScopes.filter((id) =>
                                    values.includes(id),
                                  ),
                                );
                              }}
                              options={allowedScopeOptions}
                              placeholder="Choose scopes…"
                              {...getFieldStatusProps(field)}
                              triggerDisplay="badges"
                              value={field.state.value}
                              width="100%"
                            />
                          )}
                        </form.Field>
                        <form.Field name="defaultScopes">
                          {(field) => (
                            <MultiSelector
                              hasClear
                              hasSearch
                              label="Selected by default"
                              onChange={field.handleChange}
                              options={defaultScopeOptions}
                              placeholder="No optional defaults"
                              triggerDisplay="badges"
                              value={field.state.value}
                              width="100%"
                            />
                          )}
                        </form.Field>
                      </>
                    );
                  }}
                </form.Subscribe>
                <form.Subscribe
                  selector={(state) => [state.values.clientSecret, state.values.clientId] as const}
                >
                  {([clientSecret, clientId]) => {
                    const hasSecret =
                      Boolean(clientSecret.trim()) ||
                      Boolean(
                        connector?.secretConfigured && clientId === config?.provider.clientId,
                      );
                    return (
                      <form.Field name="enabled">
                        {(field) => (
                          <Switch
                            description={
                              hasSecret
                                ? "Users may create and use connections through this connector."
                                : "Enter a client secret before enabling this connector."
                            }
                            isDisabled={!hasSecret && !field.state.value}
                            label="Enabled"
                            labelPosition="start"
                            labelSpacing="spread"
                            onChange={field.handleChange}
                            value={field.state.value}
                            width="100%"
                          />
                        )}
                      </form.Field>
                    );
                  }}
                </form.Subscribe>
              </FormLayout>
            </form>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <div className="flex w-full flex-wrap items-center justify-end gap-2">
              {connector ? (
                <>
                  <Button
                    className="mr-auto"
                    isDisabled={busy}
                    label="Delete connector"
                    onClick={() => onDelete(connector)}
                    type="button"
                    variant="destructive"
                  />
                </>
              ) : null}
              <Button label="Cancel" onClick={onClose} type="button" variant="secondary" />
              <form.Subscribe selector={(state) => state.canSubmit}>
                {(canSubmit) => (
                  <Button
                    form={formId}
                    isDisabled={!canSubmit || busy}
                    isLoading={saveMutation.isPending}
                    label={connector ? "Save connector" : "Add connector"}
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

/** Validates stable connector identifiers used by URLs, IaC, and CLI selectors. */
function validateIdentity({ value, label }: { value: unknown; label: string }) {
  const key = String(value).trim();
  if (!key) return `${label} is required.`;
  if (!/^[a-z0-9][a-z0-9._-]{0,119}$/.test(key))
    return "Use lowercase letters, numbers, dots, dashes, or underscores (120 characters maximum).";
}
/** Validates the human-readable connector name shown across admin and CLI surfaces. */
function validateName(value: unknown) {
  return validateRequired({ value, label: "Name", max: 200 });
}

/** Validates required trimmed connector form fields with a caller-provided size limit. */
function validateRequired({ value, label, max }: { value: unknown; label: string; max: number }) {
  const text = String(value).trim();
  if (!text) return `${label} is required.`;
  if (text.length > max) return `${label} must be ${max.toLocaleString()} characters or less.`;
}
/** Adapts TanStack field state to Astryx input status properties. */
function getFieldStatusProps(field: AnyFieldApi) {
  const status = getFieldStatus(field);
  return status ? { status } : {};
}
/** Returns the first visible validation error for a touched connector field. */
function getFieldStatus(field: AnyFieldApi): { type: "error"; message: string } | undefined {
  const messages = field.state.meta.errors
    .map(getErrorMessage)
    .filter((message): message is string => Boolean(message));
  return field.state.meta.isValid || messages.length === 0
    ? undefined
    : { type: "error", message: messages.join(", ") };
}
/** Normalizes unknown mutation failures for the connector admin dialog. */
function getErrorMessage(error: unknown) {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string")
    return error.message;
}
