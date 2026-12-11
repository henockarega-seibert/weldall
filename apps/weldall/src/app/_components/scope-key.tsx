/**
 * One scope, as a reader meets it: the key a grant names, the sentence that says what it allows,
 * the resource that publishes it, and whether the person the surface answers for holds it. The
 * resource table and the assignment picker both print this, so neither shows a bare key.
 */
import { Badge } from "@astryxdesign/core/Badge";
import { Text } from "@astryxdesign/core/Text";

export interface ScopeKeyProps {
  /** The key a grant names, for example `expenses:read`. */
  scopeKey: string;
  /** The catalogue's sentence for the key; empty while the catalogue is still loading. */
  description: string;
  /** The resource that publishes the scope, or null when no resource does. */
  resource: string | null;
  /** True when the person this surface answers for holds the scope. */
  held: boolean;
}

export function ScopeKey({ scopeKey, description, resource, held }: ScopeKeyProps) {
  return (
    <div className="grid gap-1" data-held={held ? "true" : "false"} data-scope-key={scopeKey}>
      <span className="flex flex-wrap items-center gap-2">
        <code className="text-sm">{scopeKey}</code>
        <Badge label={held ? "Held" : "Not held"} variant={held ? "success" : "neutral"} />
      </span>
      {description ? (
        <Text as="p" color="secondary" type="supporting">
          {description}
        </Text>
      ) : null}
      <Text as="p" color="secondary" type="supporting">
        {resource ? `${resource} publishes this scope.` : "No resource publishes this scope."}
      </Text>
    </div>
  );
}

export interface ScopeKeyGroup<T> {
  /** The publishing resource's name, or null for the scopes no resource publishes. */
  resource: string | null;
  scopes: T[];
}

/**
 * Groups the catalogue under the resource that publishes each scope, in resource-name order, with
 * the scopes no resource publishes last. A scope two resources both publish is listed once, under
 * the first of them by name, so a picker never offers the same key twice.
 */
export function groupScopesByResource<T extends { key: string }>(
  scopes: readonly T[],
  resources: readonly { name: string; scopeKeys: readonly string[] }[],
): ScopeKeyGroup<T>[] {
  const publishers = new Map<string, string>();
  for (const resource of [...resources].sort((left, right) =>
    left.name.localeCompare(right.name),
  )) {
    for (const key of resource.scopeKeys) {
      if (!publishers.has(key)) publishers.set(key, resource.name);
    }
  }
  const groups = new Map<string | null, T[]>();
  for (const scope of scopes) {
    const resource = publishers.get(scope.key) ?? null;
    groups.set(resource, [...(groups.get(resource) ?? []), scope]);
  }
  return [...groups]
    .map(([resource, grouped]) => ({ resource, scopes: grouped }))
    .sort((left, right) => {
      if (left.resource === right.resource) return 0;
      if (left.resource === null) return 1;
      if (right.resource === null) return -1;
      return left.resource.localeCompare(right.resource);
    });
}
