"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { AnyFieldApi } from "@tanstack/react-form";
import { Card } from "@astryxdesign/core/Card";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { MultiSelector } from "@astryxdesign/core/MultiSelector";
import { Switch } from "@astryxdesign/core/Switch";
import {
  TableBody,
  TableCell,
  TableContext,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ManagementBadge } from "@/components/admin/management-badge";
import { auditEventCopy } from "@/lib/audit-event-labels";
import { dateTimeAttribute, formatDateTime } from "@/lib/format-date";
import type { MachineClientDto } from "@/server/machines/service";
import { useTRPC } from "@/trpc/react";
import { HerocrumbsTitle } from "../../_components/herocrumbs";
import { useOperationToast } from "../../_components/use-operation-toast";
import { machineAuditHref } from "./machine-audit";

/** The audit page size, the newest token events the key table reads for its last-used column. */
const TOKEN_EVENT_WINDOW = 200;

/**
 * What the key table's Access cell records: the machine's live grant, which the key does not carry.
 * The cell prints beside the machine access editor, so the reader is told which of the two is the
 * stored grant and what revoking a key leaves alone.
 */
export const MACHINE_KEY_ACCESS_NOTE =
  "The machine's grant as it stands now: the machine holds it, not this key, so revoking the key leaves it unchanged.";

/**
 * How long the access grant lasts. Nothing on this page or in the policy layer bounds it, so the
 * absence is stated rather than left to be inferred from a save button.
 */
export const MACHINE_ACCESS_LIFETIME =
  "The grant has no end date, no review date and no policy ceiling: it stays as saved until an administrator saves a different selection.";

/**
 * How a machine turns a registered key into a token, in one paragraph. The page lists keys and
 * grants without saying what the machine does with them, so the flow is stated where it applies.
 * The grant, the assertion and the lifetime are the ones `server/oauth/machine.ts` serves.
 */
export const MACHINE_TOKEN_FLOW =
  "A machine obtains a token at the token endpoint with the OAuth 2.0 client credentials grant. It signs a short-lived RFC 7523 private_key_jwt assertion with its registered key and sends a matching DPoP proof with the request. Weldall returns a five-minute access token for the single resource the request names, and no refresh token, so the machine asks for a new token when the current one expires.";

/** The guide that carries the full flow, at the address the documentation site serves. */
export const MACHINE_AUTHENTICATION_DOCS_URL = "https://docs.weldall.ai/machine-authentication/";

/**
 * The lifecycle steps the audit log records for a machine, in the order they happen. The page
 * renders the log's own labels for them, and `packages/db/prisma/seed.dev.ts` writes the same
 * three event types for the machine it registers.
 */
export const MACHINE_LIFECYCLE_EVENT_TYPES = [
  "machine_client.created",
  "machine_key.registered",
  "machine_access.replaced",
] as const;

/**
 * What the lifecycle section lists: the three steps above, then the token the machine was issued and
 * the token the log refused. A machine that can sign in produces both, so the section names them.
 */
export const MACHINE_AUDIT_EVENT_TYPES = [
  ...MACHINE_LIFECYCLE_EVENT_TYPES,
  "machine_token.issued",
  "machine_token.denied",
] as const;

/**
 * What the log holds about this machine and which subject each kind of row carries, so the filtered
 * link below is read as the machine's own rows rather than its whole history.
 */
export const MACHINE_AUDIT_NOTE =
  "Weldall records this machine's creation, every key registration, every access change and every token it was issued or refused as audit events. The log prints a machine row's subject as the client id, and the link below filters on that, so the machine's own rows and its token rows come back together.";

/**
 * The token endpoint on an issuer. `server/oauth/constants.ts` composes the same URL, but it reads
 * the server environment and cannot be imported into this client component.
 * shortcut: the path is repeated here, move it into a client-safe module once a third surface needs it.
 */
export function machineTokenEndpoint(issuer: string): string {
  return `${issuer}/api/auth/oauth2/token`;
}

const subscribeToNothing = () => () => undefined;

/** The page origin; empty during server rendering, so the issuer then reads "this deployment". */
function useOrigin(): string {
  return useSyncExternalStore(
    subscribeToNothing,
    () => window.location.origin,
    () => "",
  );
}

/**
 * What a revocation takes away, in one sentence: the key and the machine that holds it by name,
 * what stops working, and that nothing brings it back. The resource delete dialog states the same
 * three things in the same shape.
 */
export function revokeKeyDescription(machineName: string, kid: string): string {
  return `Revoke ${kid} on ${machineName}? It stops every token the machine signed with that key from being accepted, so any client still presenting one is refused until the machine registers a new key. This cannot be undone.`;
}

/** The revoke confirmation, in the shape the resource delete dialog uses. */
export function RevokeKeyDialog({
  machineName,
  clientKey,
  isPending,
  onCancel,
  onConfirm,
}: {
  machineName: string | undefined;
  // Not `key`: React reserves that name for reconciliation and never passes it to the component.
  clientKey: MachineClientDto["keys"][number] | null;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog
      actionLabel="Revoke public key"
      description={
        clientKey
          ? revokeKeyDescription(machineName ?? "this machine", clientKey.kid)
          : "Revoke this public key?"
      }
      isActionLoading={isPending}
      isOpen={clientKey !== null}
      onAction={onConfirm}
      onOpenChange={(open) => {
        if (!open && !isPending) onCancel();
      }}
      title="Revoke public key?"
    />
  );
}

/**
 * `machine` is the record the page already read, so the first paint is the machine itself rather
 * than a spinner. The query keeps it live after a save, a key registration or a revoke.
 */
export function MachineDetail({
  machineId,
  machine: loadedMachine,
}: {
  machineId: string | null;
  machine?: MachineClientDto;
}) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const formId = useId();
  const keyFormId = useId();
  const accessFormId = useId();
  const isNew = machineId === null;
  const operationToast = useOperationToast();
  const [keyToRevoke, setKeyToRevoke] = useState<MachineClientDto["keys"][number] | null>(null);

  const machineQuery = useQuery({
    ...trpc.admin.machineClients.get.queryOptions({ id: machineId ?? "new" }),
    enabled: !isNew,
    ...(loadedMachine ? { initialData: loadedMachine } : {}),
  });
  const accessOptionsQuery = useQuery(trpc.admin.machineClients.accessOptions.queryOptions());
  const machineClientId = machineQuery.data?.clientId ?? "";
  // Read when the query runs rather than while rendering, so the key table paints before the audit
  // log answers. Newest first, because only the newest event per key is printed.
  // shortcut: the last-used column sees the newest 200 events of this client; a key idle for longer
  // than 200 token requests reads as Never. Raise the window if a machine ever issues more.
  const tokenEventsQuery = useQuery({
    queryKey: ["machine-token-events", machineClientId],
    queryFn: () =>
      queryClient.fetchQuery(
        trpc.admin.auditEvents.list.queryOptions({
          page: 1,
          pageSize: TOKEN_EVENT_WINDOW,
          eventType: "machine_token.issued",
          subject: machineClientId,
          sort: "occurredAt.desc",
        }),
      ),
    enabled: machineClientId !== "",
  });

  const syncMachine = async (machine: MachineClientDto) => {
    queryClient.setQueryData(trpc.admin.machineClients.get.queryKey({ id: machine.id }), machine);
    await queryClient.invalidateQueries(trpc.admin.machineClients.list.queryFilter());
  };

  const createMutation = useMutation(
    trpc.admin.machineClients.create.mutationOptions({
      onSuccess: async (machine) => {
        await syncMachine(machine);
        operationToast.success("Machine registered", "machine-save");
      },
      onError: (error) => operationToast.error("Could not register machine", error, "machine-save"),
    }),
  );
  const updateMutation = useMutation(
    trpc.admin.machineClients.update.mutationOptions({
      onSuccess: async (machine) => {
        await syncMachine(machine);
        operationToast.success("Machine saved", "machine-save");
      },
      onError: (error) => operationToast.error("Could not save machine", error, "machine-save"),
    }),
  );
  const registerKeyMutation = useMutation(
    trpc.admin.machineClients.registerKey.mutationOptions({
      onSuccess: async (machine) => {
        await syncMachine(machine);
        operationToast.success("Public key registered", "machine-key-register");
      },
      onError: (error) =>
        operationToast.error("Could not register public key", error, "machine-key-register"),
    }),
  );
  const revokeKeyMutation = useMutation(
    trpc.admin.machineClients.revokeKey.mutationOptions({
      onSuccess: async (machine) => {
        await syncMachine(machine);
        setKeyToRevoke(null);
        operationToast.success("Public key revoked", "machine-key-revoke");
      },
      onError: (error) =>
        operationToast.error("Could not revoke public key", error, "machine-key-revoke"),
    }),
  );
  const replaceAccessMutation = useMutation(
    trpc.admin.machineClients.replaceAccess.mutationOptions({
      onSuccess: async (machine) => {
        await syncMachine(machine);
        operationToast.success("Machine access saved", "machine-access-save");
      },
      onError: (error) =>
        operationToast.error("Could not save machine access", error, "machine-access-save"),
    }),
  );

  // Seed from the record the page already read, so the first render carries the stored identity and
  // grant instead of empty inputs that only fill in once an effect has run.
  const machineForm = useForm({
    defaultValues: {
      clientId: machineQuery.data?.clientId ?? "",
      name: machineQuery.data?.name ?? "",
      enabled: machineQuery.data?.enabled ?? true,
      kid: "",
      publicJwk: "",
      resourceIds: machineQuery.data?.access.resourceIds ?? [],
      scopeIds: machineQuery.data?.access.scopeIds ?? [],
    },
    onSubmit: async ({ value }) => {
      if (machineQuery.data) {
        await updateMutation.mutateAsync({
          id: machineQuery.data.id,
          name: value.name.trim(),
          enabled: value.enabled,
          expectedVersion: machineQuery.data.version,
        });
        return;
      }

      const machine = await createMutation.mutateAsync({
        clientId: value.clientId.trim(),
        name: value.name.trim(),
        key: {
          kid: value.kid.trim(),
          publicJwk: parsePublicJwk(value.publicJwk),
        },
        access: {
          resourceIds: value.resourceIds,
          scopeIds: value.scopeIds,
        },
      });
      router.push(`/admin/machines/${machine.id}`);
    },
  });
  const keyForm = useForm({
    defaultValues: { kid: "", publicJwk: "" },
    onSubmit: async ({ value }) => {
      if (!machineQuery.data) return;
      await registerKeyMutation.mutateAsync({
        clientId: machineQuery.data.id,
        kid: value.kid.trim(),
        publicJwk: parsePublicJwk(value.publicJwk),
      });
      keyForm.reset();
    },
  });
  const accessForm = useForm({
    defaultValues: {
      resourceIds: machineQuery.data?.access.resourceIds ?? [],
      scopeIds: machineQuery.data?.access.scopeIds ?? [],
    },
    onSubmit: async ({ value }) => {
      if (!machineQuery.data) return;
      await replaceAccessMutation.mutateAsync({
        clientId: machineQuery.data.id,
        resourceIds: value.resourceIds,
        scopeIds: value.scopeIds,
        expectedVersion: machineQuery.data.version,
      });
    },
  });

  useEffect(() => {
    if (!machineQuery.data) return;
    machineForm.reset({
      clientId: machineQuery.data.clientId,
      name: machineQuery.data.name,
      enabled: machineQuery.data.enabled,
      kid: "",
      publicJwk: "",
      resourceIds: machineQuery.data.access.resourceIds,
      scopeIds: machineQuery.data.access.scopeIds,
    });
    accessForm.reset({
      resourceIds: machineQuery.data.access.resourceIds,
      scopeIds: machineQuery.data.access.scopeIds,
    });
  }, [accessForm, machineForm, machineQuery.data]);

  const machine = machineQuery.data;
  const issuer = useOrigin();
  // The open machine names the tab and the h1, so both say which one it is.
  const title = isNew ? "Register machine" : (machine?.name ?? "Machine");

  if (!isNew && machineQuery.isPending) {
    return (
      <>
        <HerocrumbsTitle title={title} />
        <Text color="secondary">Loading machine…</Text>
      </>
    );
  }
  if (machineQuery.error) {
    return (
      <>
        <HerocrumbsTitle title={title} />
        <Banner
          container="card"
          description={machineQuery.error.message}
          status="error"
          title="Could not load machine"
        />
      </>
    );
  }

  const accessOptions = accessOptionsQuery.data;
  const lastUsedByKid = lastUsedByKeyId(tokenEventsQuery.data?.items ?? [], machine?.keys ?? []);
  const resourceOptions = (accessOptions?.resources ?? []).map((resource) => ({
    value: resource.id,
    label: `${resource.name} — ${resource.resourceIdentifier}${resource.enabled ? "" : " (disabled)"}`,
    disabled: !resource.enabled && !machine?.access.resourceIds.includes(resource.id),
  }));
  const scopeOptions = (accessOptions?.scopes ?? []).map((scope) => ({
    value: scope.id,
    label: scope.key,
  }));

  return (
    <>
      <HerocrumbsTitle title={title} />

      <div className="skill-detail-surface">
        <form
          className="admin-dialog-form"
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void machineForm.handleSubmit();
          }}
        >
          <section className="grid gap-4" aria-labelledby="machine-details-title">
            <div className="grid gap-1">
              <h2 className="m-0 text-xl font-semibold" id="machine-details-title">
                {title}
              </h2>
              {machine ? <ManagementBadge management={machine.management} /> : null}
              <Text color="secondary">
                {machine
                  ? `Version ${machine.version} · Updated ${formatDateTime(machine.updatedAt)}`
                  : "Register a machine client with its initial public key and allowed access."}
              </Text>
              <Text color="secondary">
                {MACHINE_TOKEN_FLOW}{" "}
                <a
                  className="underline"
                  href={MACHINE_AUTHENTICATION_DOCS_URL}
                  rel="noreferrer"
                  target="_blank"
                >
                  Read the machine authentication guide.
                </a>
              </Text>
              <dl className="m-0 grid gap-2">
                {machine ? (
                  <>
                    <div>
                      <dt className="font-semibold">Identifier</dt>
                      <dd className="m-0">
                        <code className="select-all font-mono">{machine.id}</code>
                        <Text color="secondary" type="supporting">
                          The last segment of this page&apos;s address: copy it to the end of
                          /admin/machines/ to open this machine. The OAuth client ID below is what
                          the machine sends to the token endpoint, not an address.
                        </Text>
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Created</dt>
                      <dd className="m-0">
                        <time dateTime={dateTimeAttribute(machine.createdAt)}>
                          {formatDateTime(machine.createdAt)}
                        </time>
                        {machine.evidence?.createdBy ? (
                          <Text color="secondary" type="supporting">
                            {`by ${machine.evidence.createdBy}`}
                          </Text>
                        ) : (
                          <Text color="secondary" type="supporting">
                            The audit log holds no creation event for this machine, so it names no
                            creator.
                          </Text>
                        )}
                      </dd>
                    </div>
                  </>
                ) : null}
                <div>
                  <dt className="font-semibold">Issuer</dt>
                  <dd className="m-0">
                    <code className="select-all font-mono">{issuer || "this deployment"}</code>
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">Token endpoint</dt>
                  <dd className="m-0">
                    <code className="select-all font-mono">{machineTokenEndpoint(issuer)}</code>
                  </dd>
                </div>
              </dl>
            </div>
            <Card padding={6}>
              <FormLayout>
                <machineForm.Field
                  name="clientId"
                  validators={{
                    onBlur: ({ value }) => validateClientId(value),
                    onChange: ({ value }) => validateClientId(value),
                    onSubmit: ({ value }) => validateClientId(value),
                  }}
                >
                  {(field) => (
                    <TextInput
                      isDisabled={!isNew}
                      // The client id is fixed after creation, and a disabled control is not a field
                      // the reader must fill in.
                      description="The client_id the machine sends to the token endpoint. Weldall fixes it when the machine is registered, so it never addresses this page."
                      isRequired={isNew}
                      label="OAuth client ID"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      placeholder="expenses-a"
                      {...fieldStatusProps(field)}
                      value={field.state.value}
                      width="100%"
                    />
                  )}
                </machineForm.Field>
                <machineForm.Field
                  name="name"
                  validators={{
                    onBlur: ({ value }) => validateRequiredText(value, "Name", 200),
                    onSubmit: ({ value }) => validateRequiredText(value, "Name", 200),
                  }}
                >
                  {(field) => (
                    <TextInput
                      isRequired
                      label="Name"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      placeholder="Expenses A"
                      {...fieldStatusProps(field)}
                      value={field.state.value}
                      width="100%"
                    />
                  )}
                </machineForm.Field>
                {!isNew ? (
                  <machineForm.Field name="enabled">
                    {(field) => (
                      <Switch
                        description="Deactivation blocks new tokens immediately; existing tokens expire within five minutes."
                        label="Enabled"
                        labelPosition="start"
                        labelSpacing="spread"
                        onChange={field.handleChange}
                        value={field.state.value}
                        width="100%"
                      />
                    )}
                  </machineForm.Field>
                ) : null}
              </FormLayout>
            </Card>
          </section>

          {isNew ? (
            <>
              <section className="grid gap-4" aria-labelledby="initial-key-title">
                <SectionHeading
                  description="Register an ES256 P-256 public JWK. Weldall never stores private key material."
                  id="initial-key-title"
                  title="Initial public key"
                />
                <Card padding={6}>
                  <FormLayout>
                    <machineForm.Field
                      name="kid"
                      validators={{
                        onBlur: ({ value }) => validateKid(value),
                        onChange: ({ value }) => validateKid(value),
                        onSubmit: ({ value }) => validateKid(value),
                      }}
                    >
                      {(field) => (
                        <TextInput
                          isRequired
                          label="Key ID (kid)"
                          onBlur={field.handleBlur}
                          onChange={field.handleChange}
                          placeholder="expenses-a-2026-01"
                          {...fieldStatusProps(field)}
                          value={field.state.value}
                          width="100%"
                        />
                      )}
                    </machineForm.Field>
                    <machineForm.Field
                      name="publicJwk"
                      validators={{
                        onBlur: ({ value }) => validatePublicJwk(value),
                        onSubmit: ({ value }) => validatePublicJwk(value),
                      }}
                    >
                      {(field) => (
                        <TextArea
                          isRequired
                          label="Public JWK JSON"
                          onBlur={field.handleBlur}
                          onChange={field.handleChange}
                          placeholder={'{"kty":"EC","crv":"P-256","x":"…","y":"…"}'}
                          rows={7}
                          {...fieldStatusProps(field)}
                          value={field.state.value}
                        />
                      )}
                    </machineForm.Field>
                  </FormLayout>
                </Card>
              </section>

              <section className="grid grid-cols-1 gap-4" aria-labelledby="initial-access-title">
                <SectionHeading
                  description="Select resources and scopes independently. Requested scopes must be supported by the requested resource."
                  id="initial-access-title"
                  title="Machine access"
                />
                <AccessOptionsError query={accessOptionsQuery} />
                <Card padding={6}>
                  <FormLayout>
                    <machineForm.Field name="resourceIds">
                      {(field) => (
                        <MultiSelector
                          hasClear
                          hasSearch
                          hasSelectAll
                          label="Resources"
                          onChange={field.handleChange}
                          options={resourceOptions}
                          placeholder="Choose resources…"
                          searchPlaceholder="Find resources…"
                          triggerDisplay="badges"
                          value={field.state.value}
                          width="100%"
                        />
                      )}
                    </machineForm.Field>
                    <machineForm.Field name="scopeIds">
                      {(field) => (
                        <MultiSelector
                          hasClear
                          hasSearch
                          hasSelectAll
                          label="Scopes"
                          onChange={field.handleChange}
                          options={scopeOptions}
                          placeholder="Choose scopes…"
                          searchPlaceholder="Find scopes…"
                          triggerDisplay="badges"
                          value={field.state.value}
                          width="100%"
                        />
                      )}
                    </machineForm.Field>
                  </FormLayout>
                </Card>
              </section>
            </>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button href="/admin/machines" label="Cancel" variant="secondary" />
            <machineForm.Subscribe
              selector={(state) => [state.canSubmit, state.isDefaultValue] as const}
            >
              {([canSubmit, isDefaultValue]) => (
                <Button
                  form={formId}
                  isDisabled={machineSaveIsDisabled({
                    accessOptionsFailed: Boolean(accessOptionsQuery.error),
                    accessOptionsPending: accessOptionsQuery.isPending,
                    canSubmit,
                    isDefaultValue,
                    isNew,
                  })}
                  isLoading={createMutation.isPending || updateMutation.isPending}
                  label={isNew ? "Register machine" : "Save machine"}
                  type="submit"
                  variant="primary"
                />
              )}
            </machineForm.Subscribe>
          </div>
        </form>

        {!isNew && machine ? (
          <>
            <section className="grid grid-cols-1 gap-4" aria-labelledby="registered-keys-title">
              <SectionHeading
                description="A key stays valid until it is revoked, so rotate by registering the new key before revoking the old one."
                id="registered-keys-title"
                title="Registered public keys"
              />
              <RegisteredKeysTable
                access={machine.access}
                isRevoking={revokeKeyMutation.isPending}
                keys={machine.keys}
                lastUsedByKid={lastUsedByKid}
                onRevoke={setKeyToRevoke}
                registeredBy={machine.evidence?.registeredBy}
              />
              {machine.keys.length ? (
                <div className="grid gap-1">
                  <Text color="secondary" type="supporting">
                    Each key&apos;s record id, which the audit log prints as the row&apos;s Object
                    ID:
                  </Text>
                  <ul className="m-0 grid gap-1 pl-5">
                    {machine.keys.map((key) => (
                      <li key={key.id}>
                        <Text type="supporting">
                          <code className="text-xs">{key.kid}</code>
                          {` is Object ID `}
                          <code className="text-xs">{key.id}</code>
                        </Text>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <Card padding={6}>
                <form
                  className="admin-dialog-form"
                  id={keyFormId}
                  onSubmit={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void keyForm.handleSubmit();
                  }}
                >
                  <FormLayout>
                    <keyForm.Field
                      name="kid"
                      validators={{
                        onBlur: ({ value }) => validateKid(value),
                        onChange: ({ value }) => validateKid(value),
                        onSubmit: ({ value }) => validateKid(value),
                      }}
                    >
                      {(field) => (
                        <TextInput
                          isRequired
                          label="New key ID (kid)"
                          onBlur={field.handleBlur}
                          onChange={field.handleChange}
                          placeholder="expenses-a-2026-02"
                          {...fieldStatusProps(field)}
                          value={field.state.value}
                          width="100%"
                        />
                      )}
                    </keyForm.Field>
                    <keyForm.Field
                      name="publicJwk"
                      validators={{
                        onBlur: ({ value }) => validatePublicJwk(value),
                        onSubmit: ({ value }) => validatePublicJwk(value),
                      }}
                    >
                      {(field) => (
                        <TextArea
                          isRequired
                          label="New public JWK JSON"
                          onBlur={field.handleBlur}
                          onChange={field.handleChange}
                          placeholder={'{"kty":"EC","crv":"P-256","x":"…","y":"…"}'}
                          rows={7}
                          {...fieldStatusProps(field)}
                          value={field.state.value}
                        />
                      )}
                    </keyForm.Field>
                  </FormLayout>
                  <div className="flex justify-end">
                    <keyForm.Subscribe selector={(state) => state.canSubmit}>
                      {(canSubmit) => (
                        <Button
                          form={keyFormId}
                          isDisabled={!canSubmit}
                          isLoading={registerKeyMutation.isPending}
                          label="Register public key"
                          type="submit"
                          variant="secondary"
                        />
                      )}
                    </keyForm.Subscribe>
                  </div>
                </form>
              </Card>
            </section>

            <section className="grid grid-cols-1 gap-4" aria-labelledby="machine-access-title">
              <SectionHeading
                description="Select resources and scopes independently. Requested scopes must be supported by the requested resource."
                id="machine-access-title"
                title="Machine access"
              />
              <Text color="secondary" type="supporting">
                {machineAccessSummary(machine.access)}
              </Text>
              <Text color="secondary" type="supporting">
                {MACHINE_ACCESS_LIFETIME}
              </Text>
              <AccessOptionsError query={accessOptionsQuery} />
              <Card padding={6}>
                <form
                  className="admin-dialog-form"
                  id={accessFormId}
                  onSubmit={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void accessForm.handleSubmit();
                  }}
                >
                  <FormLayout>
                    <accessForm.Field name="resourceIds">
                      {(field) => (
                        <MultiSelector
                          hasClear
                          hasSearch
                          hasSelectAll
                          label="Resources"
                          onChange={field.handleChange}
                          options={resourceOptions}
                          placeholder="Choose resources…"
                          searchPlaceholder="Find resources…"
                          triggerDisplay="badges"
                          value={field.state.value}
                          width="100%"
                        />
                      )}
                    </accessForm.Field>
                    <accessForm.Field name="scopeIds">
                      {(field) => (
                        <div id="machine-scopes">
                          <MultiSelector
                            hasClear
                            hasSearch
                            hasSelectAll
                            label="Scopes"
                            onChange={field.handleChange}
                            options={scopeOptions}
                            placeholder="Choose scopes…"
                            searchPlaceholder="Find scopes…"
                            triggerDisplay="badges"
                            value={field.state.value}
                            width="100%"
                          />
                        </div>
                      )}
                    </accessForm.Field>
                  </FormLayout>
                  <div className="flex justify-end">
                    <accessForm.Subscribe selector={(state) => state.canSubmit}>
                      {(canSubmit) => (
                        <Button
                          form={accessFormId}
                          isDisabled={
                            !canSubmit ||
                            accessOptionsQuery.isPending ||
                            Boolean(accessOptionsQuery.error)
                          }
                          isLoading={replaceAccessMutation.isPending}
                          label="Save access"
                          type="submit"
                          variant="primary"
                        />
                      )}
                    </accessForm.Subscribe>
                  </div>
                </form>
              </Card>
            </section>

            <section className="grid grid-cols-1 gap-4" aria-labelledby="machine-audit-title">
              <SectionHeading
                description={MACHINE_AUDIT_NOTE}
                id="machine-audit-title"
                title="Lifecycle in the audit log"
              />
              <Card padding={6}>
                <ul className="m-0 grid gap-2 pl-5">
                  {MACHINE_AUDIT_EVENT_TYPES.map((eventType) => (
                    <li key={eventType}>
                      <Text>{auditEventCopy(eventType).label}</Text>
                      <Text color="secondary" type="supporting">
                        {auditEventCopy(eventType).description}
                      </Text>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-end">
                  <Button
                    href={machineAuditHref(machine)}
                    label="Open the machine's audit log"
                    variant="secondary"
                  />
                </div>
              </Card>
            </section>
          </>
        ) : null}
      </div>

      <RevokeKeyDialog
        clientKey={keyToRevoke}
        machineName={machine?.name}
        isPending={revokeKeyMutation.isPending}
        onCancel={() => {
          revokeKeyMutation.reset();
          setKeyToRevoke(null);
        }}
        onConfirm={() => {
          if (machine && keyToRevoke) {
            revokeKeyMutation.mutate({ clientId: machine.id, keyId: keyToRevoke.id });
          }
        }}
      />
    </>
  );
}

function SectionHeading({
  id,
  title,
  description,
}: {
  id: string;
  title: string;
  description: string;
}) {
  return (
    <div className="grid gap-1">
      <h2 className="m-0 text-xl font-semibold" id={id}>
        {title}
      </h2>
      <Text color="secondary">{description}</Text>
    </div>
  );
}

/** The stored grant in one line, so the section answers "what can it still do" before the editor. */
function machineAccessSummary(access: MachineClientDto["access"]): string {
  const resourceCount = access.resourceIds.length;
  const scopeCount = access.scopeIds.length;
  const resourceNames = access.resources.map(({ name }) => name);
  const resources = `${resourceCount} ${resourceCount === 1 ? "resource" : "resources"}${
    resourceNames.length ? ` (${resourceNames.join(", ")})` : ""
  }`;
  const scopes = `${scopeCount} ${scopeCount === 1 ? "scope" : "scopes"}${
    access.scopeKeys.length ? ` (${access.scopeKeys.join(", ")})` : ""
  }`;
  return `Granted now: ${resources}, ${scopes}.`;
}

function AccessOptionsError({ query }: { query: { error: { message: string } | null } }) {
  return query.error ? (
    <Banner
      container="card"
      description={query.error.message}
      status="error"
      title="Could not load access options"
    />
  ) : null;
}

/**
 * The newest token each key signed, from the `machine_token.issued` events the audit log holds. A
 * key that signed no token in the window has no entry, which the row prints as Never. A token
 * cannot be signed before its key exists, so an event older than the key is not evidence of use.
 */
function lastUsedByKeyId(
  events: ReadonlyArray<{ occurredAt: string; metadata?: unknown }>,
  keys: ReadonlyArray<{ kid: string; createdAt: string }>,
) {
  const createdAtByKid = new Map(keys.map((key) => [key.kid, key.createdAt]));
  const lastUsed = new Map<string, string>();
  for (const event of events) {
    const metadata = event.metadata as { kid?: unknown } | null;
    const kid = metadata?.kid;
    if (typeof kid !== "string") continue;
    const createdAt = createdAtByKid.get(kid);
    if (createdAt && event.occurredAt < createdAt) continue;
    const current = lastUsed.get(kid);
    if (!current || event.occurredAt > current) lastUsed.set(kid, event.occurredAt);
  }
  return lastUsed;
}

/** The newest token a key signed, or Never when the audit log holds none for it. */
function LastUsedValue({ occurredAt }: { occurredAt: string | undefined }) {
  return occurredAt ? (
    <time dateTime={dateTimeAttribute(occurredAt)}>{formatDateTime(occurredAt)}</time>
  ) : (
    <Text color="secondary" type="supporting">
      Never
    </Text>
  );
}

function RegisteredKeysTable({
  keys,
  access,
  isRevoking,
  lastUsedByKid,
  onRevoke,
  registeredBy,
}: {
  keys: MachineClientDto["keys"];
  access: MachineClientDto["access"];
  isRevoking: boolean;
  lastUsedByKid: Map<string, string>;
  onRevoke: (key: MachineClientDto["keys"][number]) => void;
  // Key record id to the administrator the key's registration event names.
  registeredBy?: Record<string, string> | undefined;
}) {
  const resourceNames = access.resources.map(({ name }) => name);
  return (
    <TableContext.Provider
      value={{
        density: "balanced",
        dividers: "rows",
        hasHover: false,
        isStriped: false,
        textOverflow: "wrap",
        verticalAlign: "middle",
      }}
    >
      <Card>
        <div className="w-full overflow-x-auto" role="group" aria-label="Registered public keys">
          <table className="w-full min-w-[1220px] border-collapse text-left">
            <TableHeader>
              <TableRow isHeaderRow>
                <TableHeaderCell scope="col">Key ID</TableHeaderCell>
                <TableHeaderCell scope="col">Status</TableHeaderCell>
                <TableHeaderCell scope="col">Created</TableHeaderCell>
                <TableHeaderCell scope="col">Last used</TableHeaderCell>
                <TableHeaderCell scope="col">Access</TableHeaderCell>
                <TableHeaderCell scope="col">Thumbprint</TableHeaderCell>
                <TableHeaderCell scope="col">Actions</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {keys.map((key) => (
                <TableRow key={key.id}>
                  <TableCell>
                    <code className="text-sm">{key.kid}</code>
                  </TableCell>
                  <TableCell>
                    <div className="grid gap-1">
                      <Badge
                        label={key.revokedAt ? "Revoked" : "Active"}
                        variant={key.revokedAt ? "purple" : "success"}
                      />
                      {key.revokedAt ? (
                        <time dateTime={dateTimeAttribute(key.revokedAt)}>
                          <Text color="secondary" type="supporting">
                            {formatDateTime(key.revokedAt)}
                          </Text>
                        </time>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <time dateTime={dateTimeAttribute(key.createdAt)}>
                      {formatDateTime(key.createdAt)}
                    </time>
                    {registeredBy?.[key.id] ? (
                      <Text color="secondary" type="supporting">
                        {`by ${registeredBy[key.id]}`}
                      </Text>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <LastUsedValue occurredAt={lastUsedByKid.get(key.kid)} />
                  </TableCell>
                  <TableCell>
                    <div className="grid gap-1">
                      <Text color="secondary" type="supporting">
                        {`Resources: ${resourceNames.length ? resourceNames.join(", ") : "none"}`}
                      </Text>
                      <Text color="secondary" type="supporting">
                        {`Scopes: ${access.scopeKeys.length ? access.scopeKeys.join(", ") : "none"}`}
                      </Text>
                      <Text color="secondary" type="supporting">
                        {MACHINE_KEY_ACCESS_NOTE}
                      </Text>
                    </div>
                  </TableCell>
                  <TableCell>
                    <code className="text-xs">{key.thumbprint}</code>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end">
                      {!key.revokedAt ? (
                        <Button
                          isDisabled={isRevoking}
                          label="Revoke"
                          onClick={() => onRevoke(key)}
                          size="sm"
                          variant="destructive"
                        />
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </table>
        </div>
      </Card>
    </TableContext.Provider>
  );
}

/**
 * A form whose values still equal the record has nothing to write, so its save stays disabled: a
 * page opened to read a machine offers no action that would save nothing. The register page follows
 * the same rule, which also keeps an empty form from offering a save.
 */
export function machineSaveIsDisabled(input: {
  accessOptionsFailed: boolean;
  accessOptionsPending: boolean;
  canSubmit: boolean;
  isDefaultValue: boolean;
  isNew: boolean;
}): boolean {
  return (
    !input.canSubmit ||
    input.isDefaultValue ||
    (input.isNew && (input.accessOptionsPending || input.accessOptionsFailed))
  );
}

function validateClientId(value: unknown): string | undefined {
  const clientId = String(value).trim();
  if (!clientId) return "OAuth client ID is required.";
  return /^[A-Za-z0-9._:-]{1,128}$/.test(clientId)
    ? undefined
    : "Use 1–128 letters, numbers, dots, dashes, underscores, or colons.";
}

function validateKid(value: unknown): string | undefined {
  const kid = String(value).trim();
  if (!kid) return "Key ID is required.";
  return /^[A-Za-z0-9._:-]{1,128}$/.test(kid)
    ? undefined
    : "Use 1–128 letters, numbers, dots, dashes, underscores, or colons.";
}

function validateRequiredText(value: unknown, label: string, maxLength: number) {
  const text = String(value).trim();
  if (!text) return `${label} is required.`;
  return text.length <= maxLength ? undefined : `${label} must be ${maxLength} characters or less.`;
}

function validatePublicJwk(value: unknown): string | undefined {
  const text = String(value).trim();
  if (!text) return "Public JWK JSON is required.";
  try {
    const jwk = JSON.parse(text) as unknown;
    if (!jwk || typeof jwk !== "object" || Array.isArray(jwk)) {
      return "Public JWK must be a JSON object.";
    }
    if ("d" in jwk) return "Paste a public JWK only; private key material is not allowed.";
    if (!("kty" in jwk) || jwk.kty !== "EC" || !("crv" in jwk) || jwk.crv !== "P-256") {
      return "Public JWK must use an ES256 P-256 key (kty EC, crv P-256).";
    }
    if (!("x" in jwk) || typeof jwk.x !== "string" || !("y" in jwk) || typeof jwk.y !== "string") {
      return "Public JWK must include string x and y coordinates.";
    }
    return undefined;
  } catch {
    return "Public JWK must be valid JSON.";
  }
}

function parsePublicJwk(value: string): Record<string, unknown> {
  return JSON.parse(value) as Record<string, unknown>;
}

function fieldStatusProps(field: AnyFieldApi) {
  const messages = field.state.meta.errors
    .map(errorMessage)
    .filter((message): message is string => Boolean(message));
  return field.state.meta.isValid || messages.length === 0
    ? {}
    : { status: { type: "error" as const, message: messages.join(", ") } };
}

function errorMessage(error: unknown): string | undefined {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return typeof error.message === "string" ? error.message : undefined;
  }
  return undefined;
}
