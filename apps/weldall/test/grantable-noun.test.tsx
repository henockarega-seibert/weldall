import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionsTable } from "../src/app/admin/connections/connections-table";
import { SkillsTable } from "../src/app/admin/skills/skills-table";

/**
 * The grantable unit is called a scope on every surface a person grants it from. These tests pin
 * the four column names that carry the noun and the filter names that carry its current value, and
 * they fail if a retired noun ("permission", "Reaches") comes back to either surface.
 */
const mocks = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
}));

const emptyFilters = {
  search: "",
  status: "",
  connector: "",
  access: "",
  q: "",
  source: "",
  page: 1,
  sort: [{ id: "title", desc: false }],
};

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { key?: string } = {}) => ({
    data: options.key === "skills" ? { items: [], total: 0 } : [],
    error: null,
    isPending: false,
  }),
  useMutation: () => ({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      managed: { connections: { queryOptions: () => ({ key: "connections" }) } },
      skills: {
        list: { queryOptions: () => ({ key: "skills" }) },
        sources: { queryOptions: () => ({ key: "sources" }) },
      },
    },
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: () => ({}) }),
  parseAsInteger: { withDefault: () => ({}) },
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: () => [mocks.state, vi.fn()],
}));
// Both controls render their accessible name, which is what these tests read.
vi.mock("@astryxdesign/core/Selector", () => ({
  Selector: ({ label, value }: { label: string; value: string | null }) => (
    <select aria-label={label} defaultValue={value ?? ""} />
  ),
}));
vi.mock("@astryxdesign/core/TextInput", () => ({
  TextInput: ({ label, value }: { label: string; value: string }) => (
    <input aria-label={label} defaultValue={value} />
  ),
}));

beforeEach(() => {
  mocks.state = { ...emptyFilters };
});

function headers(html: string) {
  return [...html.matchAll(/<th\b[^>]*aria-label="([^"]*)"/gu)].map((match) => match[1] ?? "");
}

function filterNames(html: string) {
  return [...html.matchAll(/<(?:input|select)\b[^>]*aria-label="([^"]*)"/gu)].map(
    (match) => match[1] ?? "",
  );
}

function source(path: string) {
  return readFileSync(new URL(`../src/app/${path}`, import.meta.url), "utf8");
}

describe("the grantable unit is a scope", () => {
  it("names the connection columns Requested scopes and Granted scopes", () => {
    const columns = headers(renderToStaticMarkup(<ConnectionsTable />));
    expect(columns).toEqual(expect.arrayContaining(["Requested scopes", "Granted scopes"]));
    expect(columns).not.toContain("Use scopes");
    expect(columns.filter((header) => /permission/iu.test(header))).toEqual([]);
    expect(columns.filter((header) => /reaches/iu.test(header))).toEqual([]);
  });

  it("names the skills column Required scopes", () => {
    const columns = headers(renderToStaticMarkup(<SkillsTable />));
    expect(columns).toContain("Required scopes");
    expect(columns.filter((header) => /permission/iu.test(header))).toEqual([]);
  });

  it("leaves no retired noun in the connections table source", () => {
    const connections = source("admin/connections/connections-table.tsx");
    for (const retired of [
      "Requested permissions",
      "Granted permissions",
      "Granted permissions (Reaches)",
      "No permissions recorded",
    ]) {
      expect(connections).not.toContain(retired);
    }
  });

  it("leaves no retired noun in the skills directory source", () => {
    const directory = source("_components/skill-directory.tsx");
    expect(directory).not.toMatch(/permission/iu);
    expect(directory).not.toMatch(/\bReaches\b/u);
  });
});

describe("the connection filters are named after their field and value", () => {
  it("names each filter after its field while it holds nothing", () => {
    expect(filterNames(renderToStaticMarkup(<ConnectionsTable />))).toEqual([
      "Find connections",
      "Access",
      "Status",
      "Connector",
    ]);
  });

  it("appends the value each filter holds now", () => {
    mocks.state = {
      ...emptyFilters,
      search: "team",
      status: "READY",
      connector: "google-mail",
      access: "SCOPED",
    };
    expect(filterNames(renderToStaticMarkup(<ConnectionsTable />))).toEqual([
      "Find connections: team",
      "Access: Shared",
      "Status: Enabled",
      "Connector: google-mail",
    ]);
  });
});
