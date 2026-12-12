"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { AnyFieldApi } from "@tanstack/react-form";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Card } from "@astryxdesign/core/Card";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ManagementBadge } from "@/components/admin/management-badge";
import type { LoginProviderDto } from "@/server/admin/login-providers";
import { useTRPC } from "@/trpc/react";
import { ScopeKey, groupScopesByResource } from "../../_components/scope-key";
import { HerocrumbsActions } from "../../_components/herocrumbs";
import { useOperationToast } from "../../_components/use-operation-toast";
import { api } from "../login-providers/oidc-admin-api";

export function AssignmentDetail({ assignmentId }: { assignmentId: string | null }) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const formId = useId();
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const isNew = assignmentId === null;
  // A grant link carries one `?scope=` entry per missing scope, so a new form opens with the whole
  // set ticked and one save completes the grant. Repeated keys are why this reads the platform's
  // params directly: the house nuqs parsers read one comma-separated value, not repeats.
  const searchParams = useSearchParams();
  const assignmentQuery = useQuery({
    ...trpc.admin.assignments.get.queryOptions({ id: assignmentId ?? "new" }),
    enabled: !isNew,
  });
  const scopesQuery = useQuery(trpc.admin.scopes.options.queryOptions());
  // The picker names the resource that publishes each key, so it reads the same resource rows the
  // resources table shows rather than inventing a second catalogue.
  const resourcesQuery = useQuery(
    trpc.admin.resources.list.queryOptions({ page: 1, pageSize: 200, sort: "name.asc" }),
  );
  // The address this grant names has to be one a login provider can assert, so the field states the
  // binding the providers page holds. It reads the same admin endpoint that page renders, and the
  // same cache key, so both surfaces answer from one load.
  const providersQuery = useQuery({
    queryKey: ["admin", "login-providers"],
    queryFn: async () => (await api("admin-providers")).providers as LoginProviderDto[],
  });
  const signIn = signInBinding(providersQuery.data ?? []);
  const operationToast = useOperationToast();
  const deleteMutation = useMutation(
    trpc.admin.assignments.delete.mutationOptions({
      onSuccess: async () => {
        operationToast.success("Assignment deleted", "assignment-delete");
        await queryClient.invalidateQueries();
        router.push("/admin/assignments");
      },
      onError: (error) =>
        operationToast.error("Could not delete assignment", error, "assignment-delete"),
    }),
  );
  const mutation = useMutation(
    trpc.admin.assignments.replace.mutationOptions({
      onSuccess: () =>
        operationToast.success(
          isNew ? "Assignment created" : "Assignment saved",
          "assignment-save",
        ),
      onError: (error) =>
        operationToast.error("Could not save assignment", error, "assignment-save"),
    }),
  );
  const form = useForm({
    defaultValues: {
      email: "",
      scopeKeys: isNew ? preselectedScopeKeys(searchParams.getAll("scope")) : ([] as string[]),
    },
    onSubmit: async ({ value }) => {
      await mutation.mutateAsync({
        email: value.email.trim(),
        scopeKeys: value.scopeKeys,
        expectedVersion: assignmentQuery.data?.version ?? null,
      });
      await queryClient.invalidateQueries();
      router.push("/admin/assignments");
    },
  });

  useEffect(() => {
    if (!assignmentQuery.data) return;
    // keepDefaultValues: the inline defaultValues literal below is a new object every render, and
    // FormApi.update resets an untouched form to it whenever it stops matching, so a query that
    // settles after this one would wipe the loaded address and block Save.
    form.reset(
      {
        email: assignmentQuery.data.email,
        scopeKeys: assignmentQuery.data.scopes,
      },
      { keepDefaultValues: true },
    );
  }, [assignmentQuery.data, form]);

  const scopes = scopesQuery.data ?? [];

  if (!isNew && assignmentQuery.isPending) {
    return <Text color="secondary">Loading assignment…</Text>;
  }
  if (assignmentQuery.error) {
    return (
      <Banner
        container="card"
        description={assignmentQuery.error.message}
        status="error"
        title="Could not load assignment"
      />
    );
  }

  const assignment = assignmentQuery.data;
  return (
    <>
      <HerocrumbsActions>
        {assignment ? (
          <Button
            isDisabled={mutation.isPending || deleteMutation.isPending}
            isLoading={deleteMutation.isPending}
            label="Delete assignment"
            onClick={() => setIsDeleteOpen(true)}
            variant="destructive"
          />
        ) : null}
        <Button href="/admin/assignments" label="Cancel" variant="secondary" />
        <form.Subscribe selector={(state) => state.canSubmit}>
          {(canSubmit) => (
            <Button
              form={formId}
              isDisabled={
                !canSubmit ||
                scopesQuery.isPending ||
                Boolean(scopesQuery.error) ||
                deleteMutation.isPending
              }
              isLoading={mutation.isPending}
              label={isNew ? "Create assignment" : "Save assignment"}
              type="submit"
              variant="primary"
            />
          )}
        </form.Subscribe>
      </HerocrumbsActions>

      <div className="skill-detail-surface">
        <div className="grid gap-1">
          <h2 className="m-0 text-xl font-semibold">
            {isNew ? "Create assignment" : "Edit assignment"}
          </h2>
          {assignment ? <ManagementBadge management={assignment.management} /> : null}
          <Text color="secondary">
            A scope assignment may be created before the user signs in. The weldall:login system
            scope, assigned here or through a provider group, is required to authenticate the CLI
            with this server. Saving replaces this scope assignment’s complete scope set.
          </Text>
        </div>

        {scopesQuery.error ? (
          <Banner
            container="card"
            description={scopesQuery.error.message}
            status="error"
            title="Could not load scopes"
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
              <form.Field
                name="email"
                validators={{
                  onBlur: ({ value }) => validateEmail(value),
                  onChange: ({ value }) => validateEmail(value),
                  onSubmit: ({ value }) => validateEmail(value),
                }}
              >
                {(field) => {
                  const error = fieldError(field);
                  const mismatch = error
                    ? undefined
                    : signInMismatch(String(field.state.value), signIn);
                  const status = error
                    ? { type: "error" as const, message: error }
                    : mismatch
                      ? { type: "warning" as const, message: mismatch }
                      : undefined;
                  return (
                    <TextInput
                      {...(providersQuery.data ? { description: signInDomainNotice(signIn) } : {})}
                      isDisabled={!isNew}
                      isRequired
                      label="Email address"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      placeholder="person@example.com"
                      {...(status ? { status } : {})}
                      type="email"
                      value={String(field.state.value)}
                      width="100%"
                    />
                  );
                }}
              </form.Field>

              <form.Field
                name="scopeKeys"
                validators={{
                  onSubmit: ({ value }) =>
                    isNew && value.length === 0 ? "Choose at least one scope." : undefined,
                }}
              >
                {(field) => {
                  const error = fieldError(field);
                  return (
                    <ScopePicker
                      error={error}
                      isLoading={scopesQuery.isPending || resourcesQuery.isPending}
                      onChange={field.handleChange}
                      resources={resourcesQuery.data?.items ?? []}
                      scopes={scopes}
                      value={field.state.value}
                    />
                  );
                }}
              </form.Field>

              {assignment?.scopes.includes("weldall:administer") ? (
                <form.Subscribe selector={(state) => state.values.scopeKeys}>
                  {(scopeKeys) =>
                    scopeKeys.includes("weldall:administer") ? null : (
                      <Banner
                        container="card"
                        description="The server rejects this change if it would remove the final administrator."
                        status="warning"
                        title="Administrator access will be removed"
                      />
                    )
                  }
                </form.Subscribe>
              ) : null}
            </FormLayout>
          </form>
        </Card>
      </div>
      <AlertDialog
        actionLabel="Delete assignment"
        description={
          assignment
            ? `Remove all scopes from ${assignment.email}?${assignment.scopes.includes("weldall:administer") ? " This also removes administrator access and is rejected for the final administrator." : ""}`
            : "Delete this assignment?"
        }
        isActionLoading={deleteMutation.isPending}
        isOpen={isDeleteOpen}
        onAction={() => {
          if (assignment && !mutation.isPending) {
            deleteMutation.mutate({ id: assignment.id, expectedVersion: assignment.version });
          }
        }}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) {
            deleteMutation.reset();
            setIsDeleteOpen(false);
          }
        }}
        title="Delete assignment?"
      />
    </>
  );
}

/** The address domains this deployment's login providers accept, read as the sign-in route reads them. */
export type SignInBinding =
  { kind: "none" } | { kind: "open" } | { kind: "domains"; domains: string[] };

/**
 * The domains a sign-in can arrive from. A provider serves one only while it is switched on, holds a
 * secret and has been validated, and a provider that lists no domain trusts every verified address,
 * so a single open provider opens the whole deployment.
 */
export function signInBinding(providers: readonly LoginProviderDto[]): SignInBinding {
  const serving = providers.filter(
    (provider) => provider.enabled && provider.hasClientSecret && provider.validatedAt !== null,
  );
  if (serving.length === 0) return { kind: "none" };
  if (serving.some((provider) => provider.allowedEmailDomains.length === 0))
    return { kind: "open" };
  return {
    kind: "domains",
    domains: [...new Set(serving.flatMap((provider) => provider.allowedEmailDomains))].sort(),
  };
}

/** The sentence beside the email field: which addresses this deployment's sign-in will accept. */
export function signInDomainNotice(binding: SignInBinding): string {
  if (binding.kind === "none")
    return "No login provider can serve a sign-in yet, so this grant cannot resolve until one is configured.";
  if (binding.kind === "open")
    return "Sign-in accepts every verified address, so this grant resolves for any address.";
  return `Sign-in accepts ${listDomains(binding.domains)}, so an address outside ${
    binding.domains.length === 1 ? "that domain" : "those domains"
  } cannot sign in.`;
}

/** The mark under the field when the typed address is one no provider may assert. */
export function signInMismatch(email: string, binding: SignInBinding): string | undefined {
  if (binding.kind !== "domains") return undefined;
  const domain = (email.trim().toLowerCase().split("@")[1] ?? "").trim();
  if (!domain || binding.domains.includes(domain)) return undefined;
  return `${domain} is outside the sign-in ${
    binding.domains.length === 1 ? "domain" : "domains"
  } ${listDomains(binding.domains)}, so this address cannot sign in.`;
}

/** "a", "a and b", "a, b and c": the last two joined the way a sentence joins them. */
function listDomains(domains: readonly string[]): string {
  if (domains.length <= 1) return domains[0] ?? "";
  return `${domains.slice(0, -1).join(", ")} and ${domains.at(-1)}`;
}

/** The keys a grant link preselected, in the order it named them, without blanks or repeats. */
export function preselectedScopeKeys(scopeParams: readonly string[]): string[] {
  return [...new Set(scopeParams.map((key) => key.trim()).filter(Boolean))];
}

interface ScopeOption {
  id: string;
  key: string;
  description: string;
}

/**
 * The scope picker: every scope under the resource that publishes it, each row carrying the key's
 * sentence and whether this assignment already grants it, so choosing one is not reading a wall of
 * bare keys. Searching matches the key, its sentence and its resource.
 */
function ScopePicker({
  error,
  isLoading = false,
  onChange,
  resources,
  scopes,
  value,
}: {
  error?: string | undefined;
  isLoading?: boolean;
  onChange: (scopeKeys: string[]) => void;
  resources: { name: string; scopeKeys: string[] }[];
  scopes: ScopeOption[];
  value: string[];
}) {
  const titleId = useId();
  const [search, setSearch] = useState("");
  const selected = useMemo(() => new Set(value), [value]);
  const groups = useMemo(() => groupScopesByResource(scopes, resources), [resources, scopes]);
  const terms = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const shown = groups
    .map((group) => ({
      resource: group.resource,
      scopes: group.scopes.filter((scope) =>
        terms.every((term) =>
          `${scope.key} ${scope.description} ${group.resource ?? ""}`
            .toLocaleLowerCase()
            .includes(term),
        ),
      ),
    }))
    .filter((group) => group.scopes.length > 0);

  return (
    <section aria-labelledby={titleId} className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h3 className="m-0 text-base font-semibold" id={titleId}>
            Scopes
          </h3>
          <Text color="secondary">
            {selected.size} of {scopes.length} selected
          </Text>
        </div>
        <TextInput
          hasClear
          isLabelHidden
          label="Find scopes"
          onChange={setSearch}
          placeholder="Find scopes…"
          size="lg"
          startIcon="search"
          value={search}
          width={280}
        />
      </div>

      {isLoading ? (
        <Text color="secondary">Loading scopes…</Text>
      ) : shown.length > 0 ? (
        <div className="grid gap-4">
          {shown.map((group) => (
            <div className="grid gap-2" key={group.resource ?? "no-resource"}>
              <h4 className="m-0 text-sm font-semibold">
                {group.resource ?? "Scopes no resource publishes"}
              </h4>
              <div className="border-border divide-border grid divide-y overflow-hidden border">
                {group.scopes.map((scope) => (
                  <div className="flex items-start gap-3 p-3" key={scope.id}>
                    <CheckboxInput
                      isLabelHidden
                      label={`Grant ${scope.key}`}
                      onChange={(checked) =>
                        onChange(
                          checked
                            ? [...new Set([...value, scope.key])].sort()
                            : value.filter((key) => key !== scope.key),
                        )
                      }
                      value={selected.has(scope.key)}
                    />
                    <ScopeKey
                      description={scope.description}
                      held={selected.has(scope.key)}
                      resource={group.resource}
                      scopeKey={scope.key}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Text color="secondary">No scopes match this search.</Text>
      )}
      {error ? (
        <span className="text-sm text-[var(--color-text-danger)]" role="alert">
          {error}
        </span>
      ) : null}
    </section>
  );
}

function validateEmail(value: unknown): string | undefined {
  const email = String(value).trim();
  if (!email) return "Email address is required.";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? undefined : "Enter a valid email address.";
}

function fieldError(field: AnyFieldApi): string | undefined {
  const messages = field.state.meta.errors
    .map(errorMessage)
    .filter((message): message is string => Boolean(message));
  return field.state.meta.isValid || messages.length === 0 ? undefined : messages.join(", ");
}

function errorMessage(error: unknown): string | undefined {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return typeof error.message === "string" ? error.message : undefined;
  }
  return undefined;
}
