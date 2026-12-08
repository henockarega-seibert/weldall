import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  defaultPending: false,
  defaultPolicy: null as Record<string, unknown> | null,
  groups: [] as Record<string, unknown>[],
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      clientPolicies: {
        getDefault: { queryOptions: () => ({ query: "default" }) },
        listGroups: { queryOptions: () => ({ query: "groups" }) },
      },
    },
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { query: string }) =>
    options.query === "default"
      ? {
          data: state.defaultPending ? undefined : { policy: state.defaultPolicy, version: 1 },
          error: null,
          isError: false,
          isPending: state.defaultPending,
        }
      : { data: state.groups, error: null, isError: false, isPending: false },
}));
vi.mock("@astryxdesign/core/Selector", () => ({
  Selector: (props: { isDisabled?: boolean; label: string; options: { value: string }[] }) => (
    <div
      data-disabled={String(Boolean(props.isDisabled))}
      data-options={props.options.map((option) => option.value).join(",")}
      data-selector={props.label}
    />
  ),
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { ClientPoliciesPage } from "../src/app/admin/client-policies/client-policies-page";

beforeEach(() => {
  state.defaultPending = false;
  state.defaultPolicy = null;
  state.groups = [];
});

const render = () => renderToStaticMarkup(<ClientPoliciesPage />);

const group = (overrides: Record<string, unknown>) => ({
  id: "assignment-1",
  groupId: "finance",
  management: { type: "manual" },
  policy: { sandbox: true },
  providerName: "Company directory",
  version: 1,
  ...overrides,
});

describe("client policies overview", () => {
  it("says what an unset default means instead of inventing field values", () => {
    const html = render();
    expect(html).toContain("No default policy: clients use their built-in settings");
    expect(html).not.toContain("Not set");
    expect(html).not.toContain("sandbox:");
  });

  it("keeps the client policy docs link", () => {
    const html = render();
    expect(html).toContain('href="https://docs.weldall.ai/infrastructure-as-code/#client-policy"');
    expect(html).toContain("How client policies work");
  });

  it("shows only the fields the default policy sets", () => {
    state.defaultPolicy = { approvalMode: "always", sandbox: true, version: 1 };
    const html = render();
    expect(html).toContain("approvalMode: always");
    expect(html).toContain("sandbox: on");
    expect(html).not.toContain("No default policy");
  });

  it("does not claim an unset default while it is loading", () => {
    state.defaultPending = true;
    const html = render();
    expect(html).toContain("Loading the default policy…");
    expect(html).not.toContain("No default policy");
  });

  it("states why the group picker is disabled and where to fix it", () => {
    state.groups = [group({})];
    const html = render();
    expect(html).toContain('data-disabled="true"');
    expect(html).toContain("No group is waiting for a policy.");
    expect(html).toContain('href="/admin/group-providers"');
    expect(html).toContain("Group providers");
  });

  it("offers a group that has no policy yet without the disabled reason", () => {
    state.groups = [group({ groupId: "operations", id: "assignment-2", policy: null })];
    const html = render();
    expect(html).toContain('data-disabled="false"');
    expect(html).toContain('data-options="assignment-2"');
    expect(html).not.toContain("No group is waiting for a policy");
  });
});
