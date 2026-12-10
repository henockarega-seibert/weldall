import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Text } from "@astryxdesign/core/Text";
import { tableResultCountText } from "./table-count";

type Noun = { one: string; many: string };

/**
 * The one empty state every admin list renders: the total in the same status
 * slot a populated table prints, a heading naming the absence, one sentence
 * naming the cause, and one action that resolves it. The status slot is
 * rendered here rather than beside the table so an empty list states its total
 * in the same place, in the same words, as a list with rows.
 */
export function ListEmptyState({
  count,
  noun,
  heading,
  sentence,
  action,
}: {
  count: number;
  noun: Noun;
  heading: string;
  sentence: string;
  action: ReactNode;
}) {
  return (
    <Card>
      <div aria-live="polite" className="min-h-[1.25rem]" role="status">
        <Text color="secondary" type="supporting">
          {tableResultCountText(count, false, noun)}
        </Text>
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-xl font-semibold">{heading}</h2>
        <Text as="p" color="secondary">
          {sentence}
        </Text>
        <div>{action}</div>
      </div>
    </Card>
  );
}

/** No directory connection exists, so there is nothing to read groups with. */
export function GroupProvidersEmptyState({ count }: { count: number }) {
  return (
    <ListEmptyState
      action={
        <Button
          href="/admin/group-assignments/new"
          label="Create a group assignment"
          variant="primary"
        />
      }
      count={count}
      heading="Group providers come first."
      noun={{ one: "group provider", many: "group providers" }}
      sentence="Add the provider that reads groups from the directory, then create a group assignment for each group it should grant."
    />
  );
}

/** A group assignment cannot read a directory that has no provider. */
export function GroupAssignmentsEmptyState({ count }: { count: number }) {
  return (
    <ListEmptyState
      action={
        <Button href="/admin/group-providers" label="Add a group provider" variant="primary" />
      }
      count={count}
      heading="Group assignments need a group provider."
      noun={{ one: "group assignment", many: "group assignments" }}
      sentence="An assignment maps one directory group to scopes, so the provider that reads those groups has to exist first."
    />
  );
}

/** Discovery is off, so no app has been reported yet. */
export function AppsEmptyState({ count }: { count: number }) {
  return (
    <ListEmptyState
      action={<Button href="/admin/resources" label="Open resources" variant="primary" />}
      count={count}
      heading="No apps yet."
      noun={{ one: "app", many: "apps" }}
      sentence="A resource publishes its apps once “Discover apps from this resource” is on."
    />
  );
}

/** Discovery is off, so no shared agent has been reported yet. */
export function AgentsEmptyState({ count }: { count: number }) {
  return (
    <ListEmptyState
      action={<Button href="/admin/resources" label="Open resources" variant="primary" />}
      count={count}
      heading="No shared agents yet."
      noun={{ one: "shared agent", many: "shared agents" }}
      sentence="A resource publishes the agents it shares once “Discover agents from this resource” is on."
    />
  );
}
