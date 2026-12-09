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

describe("built-in default values", () => {
  it("names all six settings and what the client does with each when nothing is set", () => {
    const html = render();
    expect(html).toContain("Built-in values");
    for (const setting of [
      "Approval mode",
      "Sandbox",
      "Shell",
      "Extensions",
      "Models",
      "Home skills",
    ])
      expect(html).toContain(`<dt class="font-medium">${setting}</dt>`);
    expect(html.match(/The app decides/g)).toHaveLength(6);
    expect(html).toContain("no pins are sent");
  });

  it("says the merged policy carries only the version", () => {
    const html = render();
    expect(html).toContain("weldall policy --json");
    expect(html).toContain("version: 1");
  });

  it("points the source note at the CLI docs", () => {
    const html = render();
    expect(html).toContain("Source: the");
    expect(html).toContain("client policy reference in the CLI docs");
    expect(html).toContain('href="https://docs.weldall.ai/infrastructure-as-code/#client-policy"');
  });

  it("states which settings the client decides and which reach the app as set", () => {
    const html = render();
    expect(html).toContain("The client has the final say on four of the six");
    expect(html).toContain("Approval mode and models reach the app as set");
    expect(html).toContain(
      "a client whose build offers a sandbox applies it on macOS and on Windows 11",
    );
    expect(html).toContain("turns the shell off where its sandbox check fails");
    expect(html).toContain("any other only off");
    expect(html).toContain("skips home-skill pins the employee does not have");
  });

  it("prints no value that the docs do not state", () => {
    const html = render();
    for (const invented of ["smart_approve", "approvalMode:", "sandbox:", "developer:", "Not set"])
      expect(html).not.toContain(invented);
  });

  it("drops the block once the default sets a policy", () => {
    state.defaultPolicy = { approvalMode: "approve", version: 1 };
    const html = render();
    expect(html).not.toContain("Built-in values");
    expect(html).toContain("approvalMode: approve");
  });
});
