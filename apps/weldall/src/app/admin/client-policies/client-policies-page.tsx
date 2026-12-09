"use client";

import { useRouter } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { useQuery } from "@tanstack/react-query";
import { ManagementBadge } from "@/components/admin/management-badge";
import { useTRPC } from "@/trpc/react";
import { CLIENT_POLICY_DOCS_URL } from "../../_components/client-policy-fields";
import { HerocrumbsActions } from "../../_components/herocrumbs";

export function ClientPoliciesPage() {
  const trpc = useTRPC();
  const router = useRouter();
  const defaultQuery = useQuery(trpc.admin.clientPolicies.getDefault.queryOptions());
  const groupsQuery = useQuery(trpc.admin.clientPolicies.listGroups.queryOptions());
  const groups = groupsQuery.data ?? [];
  const withPolicy = groups.filter((group) => group.policy);
  const withoutPolicy = groups.filter((group) => !group.policy);
  const error = defaultQuery.error ?? groupsQuery.error;

  return (
    <>
      <HerocrumbsActions>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Selector
            isDisabled={withoutPolicy.length === 0}
            isLabelHidden
            label="Add a policy for a group"
            onChange={(id) => router.push(`/admin/client-policies/${id}`)}
            options={withoutPolicy.map((group) => ({
              value: group.id,
              label: `${group.groupId} (${group.providerName})`,
            }))}
            placeholder="Add group policy…"
            value=""
            width={280}
          />
          {/* The picker is disabled whenever it has nothing to offer; say why and where to fix that. */}
          {!groupsQuery.isPending && withoutPolicy.length === 0 ? (
            <Text color="secondary">
              No group is waiting for a policy. Add or sync a group in{" "}
              <a className="underline" href="/admin/group-providers">
                Group providers
              </a>
              .
            </Text>
          ) : null}
        </div>
      </HerocrumbsActions>
      {error ? (
        <Banner
          container="card"
          description={error.message}
          status="error"
          title="Could not load client policies"
        />
      ) : null}
      <Text color="secondary">
        A client policy sets how the Weldall desktop client behaves: approval mode, sandbox, shell,
        extensions, models and home skills. The default applies to everyone; a group&apos;s policy
        replaces the fields it sets for that group&apos;s members. A person&apos;s page shows the
        result.{" "}
        <a className="underline" href={CLIENT_POLICY_DOCS_URL} rel="noreferrer" target="_blank">
          How client policies work
        </a>
      </Text>
      <Card padding={6}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid gap-2">
            <Heading level={2}>Default</Heading>
            {defaultQuery.isPending ? (
              <Text color="secondary">Loading the default policy…</Text>
            ) : defaultQuery.isError ? null : defaultQuery.data?.policy ? (
              <PolicyFields policy={defaultQuery.data.policy} />
            ) : (
              <BuiltInValues />
            )}
          </div>
          <Button href="/admin/client-policies/default" label="Edit default" variant="secondary" />
        </div>
      </Card>
      <Card padding={6}>
        <div className="grid gap-4">
          <Heading level={2}>Groups</Heading>
          {groupsQuery.isPending ? <Text color="secondary">Loading groups…</Text> : null}
          {!groupsQuery.isPending && withPolicy.length === 0 ? (
            <Text color="secondary">No group has its own policy.</Text>
          ) : null}
          {withPolicy.map((group) => (
            <a
              className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4 text-inherit no-underline"
              href={`/admin/client-policies/${group.id}`}
              key={group.id}
            >
              <div className="grid gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="text-sm">{group.groupId}</code>
                  <Text color="secondary">{group.providerName}</Text>
                  <ManagementBadge management={group.management} />
                </div>
                <PolicyFields policy={group.policy} />
              </div>
              <Text color="secondary">Edit</Text>
            </a>
          ))}
        </div>
      </Card>
    </>
  );
}

/**
 * What the client does with each of the six settings when no policy sets it. Every line repeats the
 * client policy reference in the docs, so nothing here is a guess about a client's own defaults.
 */
const BUILT_IN_VALUES = [
  ["Approval mode", "The app decides."],
  [
    "Sandbox",
    "The app decides; a client whose build offers a sandbox applies it on macOS and on Windows 11.",
  ],
  [
    "Shell",
    "The app decides; a client turns the shell off where its sandbox check fails, as on Windows 10, and on Linux.",
  ],
  [
    "Extensions",
    "The app decides; a policy can turn an extension that ships with the client on or off, and any other only off.",
  ],
  ["Models", "The app decides."],
  ["Home skills", "The app decides; no pins are sent."],
] as const;

/** The unset default, stated with the documented values instead of a bare "not set". */
function BuiltInValues() {
  return (
    <div className="grid gap-3">
      <Text color="secondary">
        No default policy: clients use their built-in settings. With none set, the merged policy
        that <code className="text-sm">weldall policy --json</code> prints carries only{" "}
        <code className="text-sm">version: 1</code>, so Weldall sends no value for any of the six
        settings.
      </Text>
      <Heading level={3}>Built-in values</Heading>
      <dl className="grid gap-2">
        {BUILT_IN_VALUES.map(([setting, value]) => (
          <div key={setting}>
            <dt className="font-medium">{setting}</dt>
            <dd>
              <Text color="secondary">{value}</Text>
            </dd>
          </div>
        ))}
      </dl>
      <Text color="secondary">
        The client has the final say on four of the six: it applies the sandbox only where its build
        offers one, turns the shell off where the sandbox check fails, allows an extension that does
        not ship with it only off, and skips home-skill pins the employee does not have. Approval
        mode and models reach the app as set.
      </Text>
      <Text color="secondary">
        Source: the{" "}
        <a className="underline" href={CLIENT_POLICY_DOCS_URL} rel="noreferrer" target="_blank">
          client policy reference in the CLI docs
        </a>
        .
      </Text>
    </div>
  );
}

/** The fields a policy sets, so the overview shows what each policy does at a glance. */
function PolicyFields({ policy }: { policy: Record<string, unknown> | null }) {
  const fields = Object.entries(policy ?? {}).filter(([name]) => name !== "version");
  if (!fields.length) return <Text color="secondary">Not set</Text>;
  return (
    <div className="flex flex-wrap gap-1">
      {fields.map(([name, value]) => (
        <Badge key={name} label={fieldLabel(name, value)} />
      ))}
    </div>
  );
}

function fieldLabel(name: string, value: unknown): string {
  if (typeof value === "boolean") return `${name}: ${value ? "on" : "off"}`;
  if (name === "approvalMode") return `${name}: ${String(value)}`;
  return name;
}
