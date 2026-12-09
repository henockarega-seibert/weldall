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
  it("prints a value and a marker for each of the six settings", () => {
    const html = render();
    expect(html).toContain("Built-in values");
    const rows = settingRows(html);
    expect(rows).toHaveLength(6);
    expect(rows.map((row) => row.split(/\s(?:Reaches|The client)/)[0])).toEqual([
      "Approval mode",
      "Sandbox",
      "Shell",
      "Extensions",
      "Models",
      "Home skills",
    ]);
    expect(readableText(html).match(/Weldall sends no value/g)).toHaveLength(6);
    const values = valueRows(html);
    expect(values).toHaveLength(6);
    expect(values.filter((value) => value.includes("Weldall sends no value"))).toHaveLength(5);
    expect(values[5]).toContain("Weldall sends no pins, and an empty list means no pins");
  });

  it("states which two settings a client cannot override and which four it applies", () => {
    const rows = settingRows(render());
    const asSet = rows
      .filter((row) => row.includes("Reaches the app as set"))
      .map((row) => row.split("Reaches")[0]?.trim());
    expect(asSet).toEqual(["Approval mode", "Models"]);
    expect(rows.filter((row) => row.includes("The client decides"))).toHaveLength(4);
    expect(readableText(render())).toContain(
      "approval mode and models reach the app as set, the other four are the client's to apply",
    );
  });

  it("states what the docs say each setting comes to", () => {
    const text = readableText(render());
    expect(text).toContain("The reference names four modes (auto, smart_approve, approve, chat)");
    expect(text).toContain(
      "applies it on macOS and on Windows 11; where its system check fails it turns the shell off",
    );
    expect(text).toContain("turns the shell off where its system check fails, as on Windows 10");
    expect(text).toContain("any other extension only off");
    expect(text).toContain("A policy names one model provider");
    expect(text).toContain("The client skips any slug the employee does not have");
  });

  it("says the merged policy carries only the version", () => {
    const html = render();
    expect(html).toContain("weldall policy --json");
    expect(html).toContain("version: 1");
  });

  it("points the source note at the client policy reference and admits what it does not state", () => {
    const html = render();
    expect(html).toContain("Source: the");
    expect(html).toContain("client policy reference in the IaC docs");
    expect(html).toContain('href="https://docs.weldall.ai/infrastructure-as-code/#client-policy"');
    expect(readableText(html)).toContain(
      "The docs do not name the app's own approval mode or model list, so this page prints neither.",
    );
  });

  it("links the person page that shows the result", () => {
    const html = render();
    expect(readableText(html)).toContain("A person's page shows the result.");
    expect(html).toMatch(/<a[^>]*href="\/admin\/users"[^>]*>A person&#x27;s page<\/a>/);
    expect(readableText(html)).toContain("The result for one person is on their page: People.");
  });

  it("prints no value that the docs do not state", () => {
    const text = readableText(render());
    for (const invented of [
      "The app decides.",
      "Not set",
      "approvalMode:",
      "sandbox:",
      "smart_approve is the default",
      "defaults to",
    ])
      expect(text).not.toContain(invented);
  });

  it("drops the block once the default sets a policy", () => {
    state.defaultPolicy = { approvalMode: "approve", version: 1 };
    const html = render();
    expect(html).not.toContain("Built-in values");
    expect(html).toContain("approvalMode: approve");
  });
});

/** The term of each built-in value row, with its override marker. */
function settingRows(html: string): string[] {
  return [...html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>/g)].map((match) =>
    readableText(match[1] ?? ""),
  );
}

/** The value stated for each built-in value row. */
function valueRows(html: string): string[] {
  return [...html.matchAll(/<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((match) =>
    readableText(match[1] ?? ""),
  );
}

/** Text as a reader sees it: tags removed, entities decoded, whitespace collapsed. */
function readableText(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
