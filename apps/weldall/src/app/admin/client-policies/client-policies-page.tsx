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
        replaces the fields it sets for that group&apos;s members.{" "}
        <a className="underline" href="/admin/users">
          A person&apos;s page
        </a>{" "}
        shows the result.{" "}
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
 * What each of the six settings comes to when no policy sets it. Every line repeats the client policy
 * reference in the IaC docs, which is the only place the settings and their platform rules are
 * written down, so nothing here is a guess about a client's own defaults.
 */
const BUILT_IN_VALUES: readonly { setting: string; value: string; clientDecides: boolean }[] = [
  {
    setting: "Approval mode",
    value:
      "Weldall sends no value, so the app keeps its own. The reference names four modes (auto, smart_approve, approve, chat) and no default.",
    clientDecides: false,
  },
  {
    setting: "Sandbox",
    value:
      "Weldall sends no value, so the app keeps its own. A client whose build offers a sandbox applies it on macOS and on Windows 11; where its system check fails it turns the shell off and keeps the file tools in the project folder.",
    clientDecides: true,
  },
  {
    setting: "Shell",
    value:
      "Weldall sends no value, so the app keeps its own. A client that applies the sandbox turns the shell off where its system check fails, as on Windows 10, and on Linux.",
    clientDecides: true,
  },
  {
    setting: "Extensions",
    value:
      "Weldall sends no value, so every extension stays as the client ships it. A policy can turn an extension that ships with the client on or off, and any other extension only off.",
    clientDecides: true,
  },
  {
    setting: "Models",
    value:
      "Weldall sends no value, so the app offers its own. A policy names one model provider and the models from it that an employee may pick.",
    clientDecides: false,
  },
  {
    setting: "Home skills",
    value:
      "Weldall sends no pins, and an empty list means no pins. The client skips any slug the employee does not have.",
    clientDecides: true,
  },
];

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
      <Text color="secondary">
        Each row states what the client ends up with when no policy sets that field. The marker says
        whether the client can change what Weldall sends: approval mode and models reach the app as
        set, the other four are the client&apos;s to apply.
      </Text>
      <dl className="grid gap-3">
        {BUILT_IN_VALUES.map(({ setting, value, clientDecides }) => (
          <div className="grid gap-1" key={setting}>
            <dt className="flex flex-wrap items-center gap-2 font-medium">
              {setting}{" "}
              <Badge
                label={clientDecides ? "The client decides" : "Reaches the app as set"}
                variant={clientDecides ? "neutral" : "info"}
              />
            </dt>
            <dd className="m-0">
              <Text color="secondary">{value}</Text>
            </dd>
          </div>
        ))}
      </dl>
      <Text color="secondary">
        Source: the{" "}
        <a className="underline" href={CLIENT_POLICY_DOCS_URL} rel="noreferrer" target="_blank">
          client policy reference in the IaC docs
        </a>
        , which is where the four approval modes and the platform rules for the sandbox and the
        shell are written down. The docs do not name the app&apos;s own approval mode or model list,
        so this page prints neither.
      </Text>
      <Text color="secondary">
        The result for one person is on their page:{" "}
        <a className="underline" href="/admin/users">
          People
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
