"use client";

import { Fragment, useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import type { AnyFieldApi } from "@tanstack/react-form";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Card } from "@astryxdesign/core/Card";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { MultiSelector } from "@astryxdesign/core/MultiSelector";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ManagementBadge } from "@/components/admin/management-badge";
import { useTRPC } from "@/trpc/react";
import { HerocrumbsActions, HerocrumbsTitle } from "../../_components/herocrumbs";
import { useOperationToast } from "../../_components/use-operation-toast";
import { listing } from "@/lib/listing";
import { formatDateTime } from "@/lib/format-date";
import { failedSides, reloadedKinds, sideReloadFailureDetail } from "./catalog-reload";

const catalogStatuses = {
  fresh: { icon: "success", color: "success", label: "Fresh" },
  stale: { icon: "warning", color: "warning", label: "Stale" },
  failed: { icon: "error", color: "error", label: "Failed" },
  expired: { icon: "error", color: "error", label: "Expired" },
  pending: { icon: "info", color: "accent", label: "Pending" },
  disabled: { icon: "info", color: "accent", label: "Disabled" },
} as const;

const formatTime = (value: string | null, missing = "never") =>
  value ? formatDateTime(value) : missing;

type ResourceFormValues = {
  key: string;
  name: string;
  resourceIdentifier: string;
  authorizationServer: string;
  downstreamClientId: string;
  requestPrefixes: string;
  scopeIds: string[];
  enabled: boolean;
  skillDiscoveryEnabled: boolean;
  agentDiscoveryEnabled: boolean;
  appDiscoveryEnabled: boolean;
};

type RepointRequest = { description: string; value: ResourceFormValues };

/**
 * What a repoint costs, stated even before a field changes: the dialog's description span exists
 * whether or not a change is pending, so it never reads as an empty question.
 */
export const repointConsequence =
  "Changing the authorization server breaks every client configured against the current one. Every token already issued against this resource stops working until each client is reconfigured and reconnected.";

/** How many scope badges the picker lists before it stops. */
const scopeBadgesShown = 3;

/**
 * The scope field's own count. The picker marks the badges it leaves out with a bare "+3", which a
 * reader cannot add up without opening the list, so the field states how many are on screen.
 */
export function scopeSelectionSummary(selected: number, shown = scopeBadgesShown): string {
  if (selected === 0) return "No scopes are selected yet.";
  return selected > shown
    ? `Showing ${shown} of ${selected} selected scopes; open the list to see the rest.`
    : `Showing all ${selected} selected ${selected === 1 ? "scope" : "scopes"}.`;
}

/**
 * What a delete takes away, in one sentence. The warning above the button and the confirmation
 * dialog both read it, so the dialog cannot state less than the warning.
 */
export const deleteConsequence =
  "removes its request prefixes and everything discovered through it, and tokens already issued against it stop working. This cannot be undone.";

/** The confirmation the delete dialog prints for the resource it deletes. */
export function deleteResourceDescription(name: string): string {
  return `Delete ${name}? It ${deleteConsequence}`;
}

export function ResourceDetail({ resourceId }: { resourceId: string | null }) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const formId = useId();
  const isNew = resourceId === null;
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  // A repoint asks in a dialog first; the submitted values wait here until it is confirmed.
  const [repoint, setRepoint] = useState<RepointRequest | null>(null);
  const resourceQuery = useQuery({
    ...trpc.admin.resources.get.queryOptions({ id: resourceId ?? "new" }),
    enabled: !isNew,
  });
  const scopeOptionsQuery = useQuery(trpc.admin.scopes.options.queryOptions());
  const operationToast = useOperationToast();
  const createMutation = useMutation(
    trpc.admin.resources.create.mutationOptions({
      onSuccess: () => operationToast.success("Resource created", "resource-save"),
      onError: (error) => operationToast.error("Could not create resource", error, "resource-save"),
    }),
  );
  const updateMutation = useMutation(
    trpc.admin.resources.update.mutationOptions({
      onSuccess: () => operationToast.success("Resource saved", "resource-save"),
      onError: (error) => operationToast.error("Could not save resource", error, "resource-save"),
    }),
  );
  const deleteMutation = useMutation(
    trpc.admin.resources.delete.mutationOptions({
      onSuccess: async () => {
        operationToast.success("Resource deleted", "resource-delete");
        await queryClient.invalidateQueries();
        router.push("/admin/resources");
      },
      onError: async (error) => {
        operationToast.error("Could not delete resource", error, "resource-delete");
        await queryClient.invalidateQueries();
      },
    }),
  );
  // What a reload reads: the saved switches of the resource.
  const reloadWords =
    listing(resourceQuery.data ? reloadedKinds(resourceQuery.data) : []) || "skills";
  const reloadLabel = `${reloadWords.charAt(0).toUpperCase()}${reloadWords.slice(1)}`;
  const refreshSkillsMutation = useMutation(
    trpc.admin.resources.refreshSkills.mutationOptions({
      onSuccess: async (outcome) => {
        await queryClient.invalidateQueries();
        if (outcome === "succeeded") {
          operationToast.success(`${reloadLabel} reloaded`, "resource-skills-refresh");
          return;
        }
        const failed = failedSides(outcome);
        if (failed.length) {
          // Read after the refetch above: what the refresh left people with.
          const refreshed = queryClient.getQueryData(
            trpc.admin.resources.get.queryKey({ id: resourceId ?? "new" }),
          );
          operationToast.error(
            `Could not reload ${listing(failed)}`,
            new Error(sideReloadFailureDetail(refreshed ?? resourceQuery.data, failed)),
            "resource-skills-refresh",
          );
          return;
        }
        const detail =
          outcome === "already_running"
            ? "A refresh is already running"
            : outcome === "unavailable"
              ? "The resource is disabled, or discovers no skills, agents or apps"
              : "The refresh failed; see the discovery status for details";
        operationToast.error(
          `Could not reload ${reloadLabel.toLowerCase()}`,
          new Error(detail),
          "resource-skills-refresh",
        );
      },
      onError: (error) =>
        operationToast.error(
          `Could not reload ${reloadLabel.toLowerCase()}`,
          error,
          "resource-skills-refresh",
        ),
    }),
  );
  const mutation = isNew ? createMutation : updateMutation;
  const save = async (value: ResourceFormValues) => {
    const requestPrefixes = parsePrefixLines(value.requestPrefixes);
    if (resourceQuery.data) {
      await updateMutation.mutateAsync({
        id: resourceQuery.data.id,
        name: value.name.trim(),
        authorizationServer: value.authorizationServer.trim(),
        downstreamClientId: value.downstreamClientId.trim(),
        requestPrefixes,
        scopeIds: value.scopeIds,
        enabled: value.enabled,
        skillDiscoveryEnabled: value.skillDiscoveryEnabled,
        agentDiscoveryEnabled: value.agentDiscoveryEnabled,
        appDiscoveryEnabled: value.appDiscoveryEnabled,
        expectedVersion: resourceQuery.data.version,
      });
    } else {
      await createMutation.mutateAsync({
        key: value.key.trim(),
        name: value.name.trim(),
        resourceIdentifier: value.resourceIdentifier.trim(),
        authorizationServer: value.authorizationServer.trim(),
        downstreamClientId: value.downstreamClientId.trim(),
        requestPrefixes,
        scopeIds: value.scopeIds,
        enabled: value.enabled,
        skillDiscoveryEnabled: value.skillDiscoveryEnabled,
        agentDiscoveryEnabled: value.agentDiscoveryEnabled,
        appDiscoveryEnabled: value.appDiscoveryEnabled,
      });
    }
    await queryClient.invalidateQueries();
    router.push("/admin/resources");
  };
  const form = useForm({
    defaultValues: {
      key: "",
      name: "",
      resourceIdentifier: "",
      authorizationServer: "",
      downstreamClientId: "",
      requestPrefixes: "",
      scopeIds: [] as string[],
      enabled: true,
      skillDiscoveryEnabled: false,
      agentDiscoveryEnabled: false,
      appDiscoveryEnabled: false,
    },
    onSubmit: async ({ value }) => {
      // Nothing is saved until the dialog names what the repoint breaks and it is confirmed.
      const description = repointChange(resourceQuery.data, value);
      if (description) {
        setRepoint({ description, value });
        return;
      }
      await save(value);
    },
  });

  useEffect(() => {
    if (!resourceQuery.data) return;
    form.reset({
      key: resourceQuery.data.key,
      name: resourceQuery.data.name,
      resourceIdentifier: resourceQuery.data.resourceIdentifier,
      authorizationServer: resourceQuery.data.authorizationServer,
      downstreamClientId: resourceQuery.data.downstreamClientId,
      requestPrefixes: resourceQuery.data.requestPrefixes.join("\n"),
      scopeIds: resourceQuery.data.scopeIds,
      enabled: resourceQuery.data.enabled,
      skillDiscoveryEnabled: resourceQuery.data.skillDiscoveryEnabled,
      agentDiscoveryEnabled: resourceQuery.data.agentDiscoveryEnabled,
      appDiscoveryEnabled: resourceQuery.data.appDiscoveryEnabled,
    });
  }, [form, resourceQuery.data]);

  const current = resourceQuery.data;
  // The open resource names the page, so the tab and the h1 both say which one it is.
  const title = isNew ? "Create resource" : (current?.name ?? "Resource");

  if (!isNew && resourceQuery.isPending) {
    return (
      <>
        <HerocrumbsTitle title={title} />
        <Text color="secondary">Loading resource…</Text>
      </>
    );
  }
  if (resourceQuery.error) {
    return (
      <>
        <HerocrumbsTitle title={title} />
        <Banner
          container="card"
          status="error"
          title="Could not load resource"
          description={resourceQuery.error.message}
        />
      </>
    );
  }
  const scopeOptions = scopeOptionsQuery.data ?? [];
  const discoversSides = Boolean(current?.agentDiscoveryEnabled || current?.appDiscoveryEnabled);

  return (
    <>
      <HerocrumbsTitle title={title} />
      <HerocrumbsActions>
        {/* The list is the way back; Cancel below the form only drops the edit. */}
        <Button href="/admin/resources" label="Back to resources" variant="secondary" />
        {current ? (
          <HStack gap={1} vAlign="center">
            <Button
              href={`/admin/skills?source=${encodeURIComponent(current.id)}`}
              label={`View skills (${current.catalogStatus?.skillCount ?? 0})`}
              variant="secondary"
            />
            <Button
              href={`/admin/agents?source=${encodeURIComponent(current.id)}`}
              label={`View agents (${current.catalogStatus?.agentCount ?? 0})`}
              variant="secondary"
            />
            <Button
              href={`/admin/apps?source=${encodeURIComponent(current.id)}`}
              label={`View apps (${current.catalogStatus?.appCount ?? 0})`}
              variant="secondary"
            />
          </HStack>
        ) : null}
        {current ? (
          <Button
            isDisabled={
              !current.enabled ||
              !(
                current.skillDiscoveryEnabled ||
                current.agentDiscoveryEnabled ||
                current.appDiscoveryEnabled
              ) ||
              mutation.isPending ||
              deleteMutation.isPending
            }
            isLoading={refreshSkillsMutation.isPending}
            label={`Reload ${reloadLabel.toLowerCase()}`}
            onClick={() => refreshSkillsMutation.mutate({ id: current.id })}
            type="button"
            variant="secondary"
          />
        ) : null}
      </HerocrumbsActions>
      <div className="skill-detail-surface">
        <div className="grid gap-1">
          {current ? <ManagementBadge management={current.management} /> : null}
          <Text color="secondary">
            {current
              ? `Version ${current.version} · Updated ${formatDateTime(current.updatedAt)}`
              : "Register an OAuth resource and the HTTPS request areas it accepts."}
          </Text>
        </div>
        {current ? (
          <Text color="secondary" type="body">
            Discovery is set with the switches below. The resources table's Skill discovery, Agent
            discovery and App discovery columns report the state shown here; they cannot change it.
          </Text>
        ) : null}
        {current?.catalogStatus ? (
          <div className="grid gap-1">
            {current.skillDiscoveryEnabled || !discoversSides ? (
              <>
                <HStack gap={2} vAlign="center">
                  <Icon
                    icon={catalogStatuses[current.catalogStatus.state].icon}
                    color={catalogStatuses[current.catalogStatus.state].color}
                    size="sm"
                  />
                  <Text type="body">
                    Skill discovery: {catalogStatuses[current.catalogStatus.state].label}
                  </Text>
                </HStack>
                <Text color="secondary" type="body">
                  {`Discovered skills: ${current.catalogStatus.skillCount} · Last attempt: ${formatTime(
                    current.catalogStatus.lastAttemptAt,
                  )} · Last successful refresh: ${formatTime(
                    current.catalogStatus.lastSuccessfulRefreshAt,
                  )}${
                    current.catalogStatus.lastFailureCategory
                      ? ` · Last failure: ${current.catalogStatus.lastFailureCategory} at ${formatTime(
                          current.catalogStatus.lastFailureAt,
                          "unknown",
                        )}`
                      : ""
                  }`}
                </Text>
              </>
            ) : null}
            {(["agents", "apps"] as const).map((kind) => {
              const side = current.catalogStatus?.[kind];
              if (!side) return null;
              const item = kind === "agents" ? "agent" : "app";
              const count =
                kind === "agents"
                  ? current.catalogStatus?.agentCount
                  : current.catalogStatus?.appCount;
              return (
                <Fragment key={kind}>
                  <HStack gap={2} vAlign="center">
                    <Icon
                      icon={catalogStatuses[side.state].icon}
                      color={catalogStatuses[side.state].color}
                      size="sm"
                    />
                    <Text type="body">
                      {item === "agent" ? "Agent" : "App"} discovery:{" "}
                      {catalogStatuses[side.state].label}
                    </Text>
                  </HStack>
                  <Text color="secondary" type="body">
                    {`Discovered ${kind}: ${count ?? 0}${
                      current.skillDiscoveryEnabled
                        ? ""
                        : ` · Last attempt: ${formatTime(current.catalogStatus?.lastAttemptAt ?? null)}`
                    } · Last successful ${item} refresh: ${formatTime(
                      side.lastSuccessfulRefreshAt,
                    )}${
                      side.lastFailureCategory
                        ? ` · Last ${item} failure: ${side.lastFailureCategory} at ${formatTime(
                            side.lastFailureAt,
                            "unknown",
                          )}`
                        : ""
                    }${
                      side.skippedCount
                        ? ` · Left out as invalid: ${side.skippedCount} ${
                            side.skippedCount === 1 ? item : kind
                          }`
                        : ""
                    }`}
                  </Text>
                </Fragment>
              );
            })}
          </div>
        ) : null}
        {scopeOptionsQuery.error ? (
          <Banner
            container="card"
            status="error"
            title="Could not load scopes"
            description={scopeOptionsQuery.error.message}
          />
        ) : null}
        <Card padding={6}>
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
              <form.Field name="key" validators={{ onSubmit: ({ value }) => validateKey(value) }}>
                {(field) => (
                  <TextInput
                    description="The key names this resource in the CLI, in IaC files and in audit events. It is fixed once the resource exists."
                    disabledMessage="The resource key is fixed after creation: the CLI, IaC files and audit records already reference it."
                    isDisabled={!isNew}
                    isRequired
                    label="Resource key"
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    placeholder="expenses"
                    {...fieldStatusProps(field)}
                    value={String(field.state.value)}
                    width="100%"
                  />
                )}
              </form.Field>
              <form.Field
                name="name"
                validators={{
                  onSubmit: ({ value }) => required(value, "Name", 200),
                }}
              >
                {(field) => (
                  <TextInput
                    isRequired
                    label="Name"
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    placeholder="Expenses"
                    {...fieldStatusProps(field)}
                    value={String(field.state.value)}
                    width="100%"
                  />
                )}
              </form.Field>
              <form.Field
                name="resourceIdentifier"
                validators={{
                  onSubmit: ({ value }) => validateHttps(value, "Resource identifier"),
                }}
              >
                {(field) => (
                  <TextInput
                    description="The identifier is the audience every token for this resource is minted for. It is fixed once the resource exists."
                    disabledMessage="The resource identifier is fixed after creation: every token already minted for this audience would be invalidated."
                    isDisabled={!isNew}
                    isRequired
                    label="Resource identifier"
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    placeholder="https://expenses.example/api"
                    {...fieldStatusProps(field)}
                    value={String(field.state.value)}
                    width="100%"
                  />
                )}
              </form.Field>
              <form.Field
                name="authorizationServer"
                validators={{ onSubmit: ({ value }) => validateOrigin(value) }}
              >
                {(field) => (
                  <TextInput
                    description="Where this resource's tokens are minted, and where the downstream client below is registered. That server's administrator owns the client; changing the server here breaks every client configured against the current one."
                    isRequired
                    label="Authorization server"
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    placeholder="https://expenses.example"
                    {...fieldStatusProps(field)}
                    value={String(field.state.value)}
                    width="100%"
                  />
                )}
              </form.Field>
              <form.Field
                name="downstreamClientId"
                validators={{
                  onSubmit: ({ value }) => required(value, "Downstream client ID", 200),
                }}
              >
                {(field) => (
                  <TextInput
                    description="The OAuth client that tokens for this resource are minted for. It is registered at the authorization server above, so that server's administrator owns it and its settings. A machine client ID is a different object: it is owned by this deployment, registered here under Machine clients, and names the machine that authenticates to Weldall with its own key."
                    isRequired
                    label="Downstream client ID"
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    placeholder="weldall-cli-at-expenses"
                    {...fieldStatusProps(field)}
                    value={String(field.state.value)}
                    width="100%"
                  />
                )}
              </form.Field>
              <form.Field
                name="requestPrefixes"
                validators={{ onSubmit: ({ value }) => validatePrefixes(value) }}
              >
                {(field) => (
                  <TextArea
                    isRequired
                    label="Request prefixes"
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    placeholder="https://expenses.example/api"
                    rows={5}
                    {...fieldStatusProps(field)}
                    value={String(field.state.value)}
                  />
                )}
              </form.Field>
              <form.Field name="scopeIds">
                {(field) => (
                  <MultiSelector
                    hasClear
                    hasSearch
                    hasSelectAll
                    description={scopeSelectionSummary(field.state.value.length)}
                    label="Supported scopes"
                    maxBadges={scopeBadgesShown}
                    onChange={field.handleChange}
                    options={scopeOptions.map((scope) => ({
                      value: scope.id,
                      label: scope.key,
                    }))}
                    placeholder="Choose scopes…"
                    searchPlaceholder="Find scopes…"
                    triggerDisplay="badges"
                    value={field.state.value}
                    width="100%"
                  />
                )}
              </form.Field>
              <form.Field name="enabled">
                {(field) => (
                  <Switch
                    description="Disabled resources are hidden from the CLI and rejected during token exchange."
                    label="Enabled"
                    labelPosition="start"
                    labelSpacing="spread"
                    onChange={field.handleChange}
                    value={field.state.value}
                    width="100%"
                  />
                )}
              </form.Field>
              <form.Field name="skillDiscoveryEnabled">
                {(field) => (
                  <Switch
                    description="Trust this resource to publish read-only agent instructions. Discovered documents and refresh status are stored in PostgreSQL."
                    label="Discover skills from this resource"
                    labelPosition="start"
                    labelSpacing="spread"
                    onChange={field.handleChange}
                    value={field.state.value}
                    width="100%"
                  />
                )}
              </form.Field>
              <form.Field name="agentDiscoveryEnabled">
                {(field) => (
                  <Switch
                    description="Trust this resource to publish agents that people shared through it, and to say who owns each agent and which permissions open it. A person sees an agent they own or hold one of its permissions for."
                    label="Discover agents from this resource"
                    labelPosition="start"
                    labelSpacing="spread"
                    onChange={field.handleChange}
                    value={field.state.value}
                    width="100%"
                  />
                )}
              </form.Field>
              <form.Field name="appDiscoveryEnabled">
                {(field) => (
                  <Switch
                    description="Trust this resource to publish the apps it knows of, such as repositories in your Git host, and to say who owns each app and which permissions open it. A person sees an app they own or hold one of its permissions for; administrators see every app under Apps. Weldall only reads apps and changes nothing at the resource."
                    label="Discover apps from this resource"
                    labelPosition="start"
                    labelSpacing="spread"
                    onChange={field.handleChange}
                    value={field.state.value}
                    width="100%"
                  />
                )}
              </form.Field>
            </FormLayout>
          </form>
        </Card>
        <HStack gap={2} justify="end" vAlign="center">
          <form.Subscribe selector={(state) => state.canSubmit}>
            {(canSubmit) => (
              <Button
                form={formId}
                isDisabled={
                  !canSubmit || deleteMutation.isPending || refreshSkillsMutation.isPending
                }
                isLoading={mutation.isPending}
                label={isNew ? "Create resource" : "Save resource"}
                type="submit"
                variant="primary"
              />
            )}
          </form.Subscribe>
          <Button href="/admin/resources" label="Cancel" variant="secondary" />
        </HStack>
        {current ? (
          <>
            <Divider />
            <HStack gap={3} justify="between" vAlign="center">
              <Text color="secondary" type="body">
                {`Deleting this resource ${deleteConsequence}`}
              </Text>
              <Button
                isDisabled={mutation.isPending || refreshSkillsMutation.isPending}
                label="Delete resource"
                onClick={() => setIsDeleteOpen(true)}
                type="button"
                variant="destructive"
              />
            </HStack>
          </>
        ) : null}
      </div>
      <AlertDialog
        actionLabel="Delete resource"
        description={deleteResourceDescription(current?.name ?? "this resource")}
        isActionLoading={deleteMutation.isPending}
        isOpen={isDeleteOpen}
        onAction={() => {
          if (current) {
            deleteMutation.mutate({ id: current.id, expectedVersion: current.version });
          }
        }}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) {
            deleteMutation.reset();
            setIsDeleteOpen(false);
          }
        }}
        title="Delete resource?"
      />
      <RepointDialog
        isSaving={mutation.isPending}
        onCancel={() => setRepoint(null)}
        onConfirm={() => {
          const pending = repoint;
          setRepoint(null);
          // The mutation's own onError reports the failure, so nothing here has to handle it.
          if (pending) void save(pending.value).catch(() => {});
        }}
        request={repoint}
      />
    </>
  );
}

/** The repoint confirmation, in the dialog shape the delete path uses. */
export function RepointDialog({
  isSaving,
  onCancel,
  onConfirm,
  request,
}: {
  isSaving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  request: RepointRequest | null;
}) {
  return (
    <AlertDialog
      actionLabel="Repoint resource"
      description={request?.description ?? repointConsequence}
      isActionLoading={isSaving}
      isOpen={request !== null}
      onAction={onConfirm}
      onOpenChange={(open) => {
        if (!open && !isSaving) onCancel();
      }}
      title="Repoint resource?"
    />
  );
}

/**
 * What a change to the two fields that decide where tokens are minted and exchanged breaks, as
 * the confirmation dialog names it. Undefined while both still match the saved resource.
 */
export function repointChange(
  current: { authorizationServer: string; downstreamClientId: string; name: string } | undefined,
  next: { authorizationServer: string; downstreamClientId: string },
): string | undefined {
  if (!current) return undefined;
  const changed = [
    next.authorizationServer.trim() === current.authorizationServer
      ? undefined
      : `the authorization server from ${current.authorizationServer} to ${next.authorizationServer.trim()}`,
    next.downstreamClientId.trim() === current.downstreamClientId
      ? undefined
      : `the downstream client ID from ${current.downstreamClientId} to ${next.downstreamClientId.trim()}`,
  ].filter((field): field is string => Boolean(field));
  if (!changed.length) return undefined;
  return `Changing ${listing(changed)} changes where tokens are minted and exchanged. Every connection and every token already issued against ${current.name} stops working until each client is reconfigured and reconnected.`;
}

const parsePrefixLines = (value: string) => [
  ...new Set(
    value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  ),
];

function validateKey(value: unknown) {
  const key = String(value).trim();
  if (!key) return "Resource key is required.";
  if (!/^[a-z0-9._-]+$/.test(key))
    return "Use lowercase letters, numbers, dots, dashes, or underscores.";
  return key.length <= 120 ? undefined : "Resource key must be 120 characters or less.";
}

function required(value: unknown, label: string, max: number) {
  const text = String(value).trim();
  if (!text) return `${label} is required.`;
  return text.length <= max ? undefined : `${label} must be ${max} characters or less.`;
}

function validateHttps(value: unknown, label: string) {
  try {
    const url = new URL(String(value).trim());
    return url.protocol === "https:" && !url.username && !url.password && !url.hash
      ? undefined
      : `${label} must be an HTTPS URL without credentials or a fragment.`;
  } catch {
    return `${label} must be an absolute HTTPS URL.`;
  }
}

function validateOrigin(value: unknown) {
  const error = validateHttps(value, "Authorization server");
  if (error) return error;
  const url = new URL(String(value).trim());
  return url.pathname === "/" && !url.search && !url.hash
    ? undefined
    : "Authorization server must be an HTTPS origin without path, query, or fragment.";
}

function validatePrefixes(value: unknown) {
  const prefixes = parsePrefixLines(String(value));
  if (!prefixes.length) return "At least one request prefix is required.";
  for (const prefix of prefixes) {
    const error = validateHttps(prefix, "Request prefix");
    if (error) return error;
    const url = new URL(prefix);
    if (url.search || url.hash) return "Request prefixes must not contain a query or fragment.";
  }
  return undefined;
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
