import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  defaultPolicy: null as Record<string, unknown> | null,
  groups: [] as Record<string, unknown>[],
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn() }),
}));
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
          data: { policy: state.defaultPolicy, version: 1 },
          error: null,
          isError: false,
          isPending: false,
        }
      : { data: state.groups, error: null, isError: false, isPending: false },
}));
vi.mock("@astryxdesign/core/Selector", () => ({
  Selector: (props: { label: string; options: { value: string }[] }) => (
    <div data-options={props.options.map((option) => option.value).join(",")} />
  ),
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HerocrumbsTitle: ({ title }: { title: string }) => <span>{title}</span>,
}));

import ClientPoliciesRoute from "../src/app/admin/client-policies/page";

beforeEach(() => {
  state.defaultPolicy = null;
  state.groups = [];
});

const render = () => renderToStaticMarkup(<ClientPoliciesRoute />);

const group = (overrides: Record<string, unknown>) => ({
  id: "assignment-1",
  groupId: "finance",
  management: { type: "manual" },
  policy: { sandbox: true },
  providerName: "Company directory",
  version: 1,
  ...overrides,
});

/** The six settings the page must account for, in the order the reference lists them. */
const SETTINGS = [
  "Approval mode",
  "Sandbox",
  "Shell",
  "Extensions",
  "Models",
  "Home skills",
] as const;

describe("which client a policy governs", () => {
  it("names the desktop client and the extension it runs in", () => {
    const text = readableText(render());
    expect(text).toContain(
      "Client policies govern the Weldall desktop client, the app an employee installs with the Weldall extension.",
    );
  });

  it("says how the CLI and machine clients differ and links both pages", () => {
    const html = render();
    const text = readableText(html);
    expect(text).toContain(
      "on other pages are OAuth clients, so their client IDs name token identities",
    );
    expect(html).toMatch(/<a[^>]*href="\/admin\/cli"[^>]*>CLI<\/a>/);
    expect(html).toMatch(/<a[^>]*href="\/admin\/machines"[^>]*>machine clients<\/a>/);
  });

  it("does not claim the policy governs the CLI, and says the CLI prints it", () => {
    const text = readableText(render());
    expect(text).not.toMatch(/governs? the CLI/iu);
    expect(text).toContain("The CLI prints the merged policy with weldall policy.");
  });
});

describe("each setting prints a value or why it has none", () => {
  it("prints a value for all six settings when no policy sets them", () => {
    const html = render();
    const terms = [...html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>/g)].map(
      (match) => readableText(match[1] ?? "").split(/\s(?:Reaches|The client)/)[0],
    );
    expect(terms).toEqual([...SETTINGS]);

    const values = [...html.matchAll(/<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((match) =>
      readableText(match[1] ?? ""),
    );
    expect(values).toHaveLength(6);
    for (const value of values) expect(value.length).toBeGreaterThan(0);
    expect(values.filter((value) => value.startsWith("Weldall sends no value"))).toHaveLength(5);
    expect(values[5]).toContain("Weldall sends no pins");
  });

  it("states why a setting a policy leaves out has no value, naming all six", () => {
    const text = readableText(render());
    expect(text).toContain(
      "Each card prints what its policy sets. A setting a policy leaves out keeps the client's own value: the app keeps its approval mode and model list, the client's system check decides the sandbox and the shell, extensions stay as the client ships them, and no home skill is pinned.",
    );
    for (const setting of ["approval mode", "model list", "sandbox", "shell", "extensions"]) {
      expect(text.toLowerCase()).toContain(setting);
    }
    expect(text).toContain("no home skill is pinned");
  });

  it("prints the value a policy sets for each field the card shows", () => {
    state.defaultPolicy = { approvalMode: "approve", sandbox: true, shell: false, version: 1 };
    const html = render();
    expect(html).toContain("approvalMode: approve");
    expect(html).toContain("sandbox: on");
    expect(html).toContain("shell: off");
    expect(html).not.toContain("Built-in values");
  });

  it("prints a group policy beside the group it governs", () => {
    state.groups = [group({})];
    const html = render();
    expect(html).toContain("finance");
    expect(html).toContain("sandbox: on");
  });

  it("states the rule once, not beside every card", () => {
    state.groups = [group({}), group({ groupId: "operations", id: "assignment-2" })];
    const text = readableText(render());
    expect(text.split("A setting a policy leaves out keeps the client's own value")).toHaveLength(
      2,
    );
  });
});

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
