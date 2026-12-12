import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Every shape a numeric day/month/year date takes on screen, e.g. 01/02/2026 or 1/2/2026. */
const NUMERIC_DAY_MONTH_YEAR = /\b\d{1,2}\/\d{1,2}\/\d{4}\b/;

const mocks = vi.hoisted(() => ({
  /** What each page's query returns, keyed by the router path the page asks for. */
  rows: {
    users: { items: [] as unknown[], total: 0 },
    scopes: { items: [] as unknown[], total: 0 },
    resource: null as unknown,
  },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey?: unknown[] }) => {
    const key = JSON.stringify(options.queryKey ?? []);
    const page = (data: unknown) => ({ data, error: null, isPending: false });
    if (key.includes('"users"')) return page(mocks.rows.users);
    if (key.includes('"options"')) return page([]);
    if (key.includes('"scopes"')) return page(mocks.rows.scopes);
    return page(mocks.rows.resource);
  },
  useMutation: () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn(), reset: vi.fn() }),
  useQueryClient: () => ({ getQueryData: vi.fn(), invalidateQueries: vi.fn() }),
}));
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string[]) => ({ queryKey: key, queryFn: () => Promise.resolve(null) });
  const mutationOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        users: { list: { queryOptions: () => queryOptions(["users"]) } },
        assignments: { list: { queryOptions: () => queryOptions(["assignments"]) } },
        scopes: {
          list: { queryOptions: () => queryOptions(["scopes"]) },
          options: { queryOptions: () => queryOptions(["scopes", "options"]) },
          create: { mutationOptions },
          update: { mutationOptions },
          delete: { mutationOptions },
        },
        resources: {
          get: { queryKey: () => ["resource"], queryOptions: () => queryOptions(["resource"]) },
          create: { mutationOptions },
          update: { mutationOptions },
          delete: { mutationOptions },
          refreshSkills: { mutationOptions },
        },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: () => [{ q: "", page: 1, sort: [] }, vi.fn()],
}));
// The real form keeps its values in effects, which a static render never runs.
vi.mock("@tanstack/react-form", () => ({
  useForm: (options: { defaultValues: Record<string, unknown> }) => ({
    Field: ({ children, name }: { children: (field: unknown) => unknown; name: string }) =>
      children({
        handleBlur: vi.fn(),
        handleChange: vi.fn(),
        state: { meta: { errors: [], isValid: true }, value: options.defaultValues[name] },
      }),
    Subscribe: ({
      children,
      selector,
    }: {
      children: (s: unknown) => unknown;
      selector: (s: unknown) => unknown;
    }) => children(selector({ canSubmit: true, values: options.defaultValues })),
    handleSubmit: vi.fn(),
    reset: vi.fn(),
  }),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));

import { formatDateTime } from "../src/lib/format-date";
import { ResourceDetail } from "../src/app/admin/resources/resource-detail";
import { ScopesTable } from "../src/app/admin/scopes/scopes-table";
import { UsersTable } from "../src/app/admin/users/users-table";

/** Text as a reader sees it: tags removed, whitespace collapsed. */
const readableText = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const user = (createdAt: string) => ({
  createdAt,
  email: "sam@example.com",
  emailVerified: true,
  id: "user-1",
  name: "Sam Sample",
});

const scope = (updatedAt: string) => ({
  assignmentCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  description: "Read expenses",
  id: "scope-1",
  isSystem: false,
  key: "expenses:read",
  management: { type: "manual" },
  updatedAt,
  version: 1,
});

const resource = (updatedAt: string) => ({
  agentDiscoveryEnabled: false,
  appDiscoveryEnabled: false,
  authorizationServer: "https://expenses.example",
  catalogStatus: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  downstreamClientId: "weldall-cli-at-expenses",
  enabled: true,
  id: "resource-1",
  key: "expenses",
  management: { type: "manual" },
  name: "Expense Service",
  requestPrefixes: ["https://expenses.example/api"],
  resourceIdentifier: "https://expenses.example/api",
  scopeIds: [],
  scopeKeys: [],
  skillDiscoveryEnabled: false,
  updatedAt,
  version: 3,
});

beforeEach(() => {
  mocks.rows.users = { items: [], total: 0 };
  mocks.rows.scopes = { items: [], total: 0 };
  mocks.rows.resource = null;
});

/** One instant, seeded into every page below so their renderings can be compared. */
const INSTANT = "2026-03-04T13:05:09.000Z";
const RENDERED = formatDateTime(INSTANT);

describe("the shared admin date format", () => {
  it("names the month instead of writing a numeric d/m/y date", () => {
    expect(RENDERED).not.toMatch(NUMERIC_DAY_MONTH_YEAR);
    expect(RENDERED).toMatch(/[A-Za-z]{3,}/);
  });

  it("carries seconds, so two rows minutes apart never read the same", () => {
    const first = formatDateTime(INSTANT);
    const second = formatDateTime("2026-03-04T13:06:09.000Z");

    expect(first).toMatch(/:\d{2}:\d{2}/);
    expect(second).toMatch(/:\d{2}:\d{2}/);
    expect(first).not.toBe(second);
  });

  it("accepts the Date and the string a page holds, and renders both the same", () => {
    expect(formatDateTime(new Date(INSTANT))).toBe(formatDateTime(INSTANT));
  });
});

describe("the dates the admin pages render", () => {
  it("writes the first sign-in of a person with the month by name", () => {
    mocks.rows.users = { items: [user(INSTANT)], total: 1 };
    const text = readableText(renderToStaticMarkup(createElement(UsersTable)));

    expect(text).toContain("Sam Sample");
    expect(text).toContain(RENDERED);
    expect(text).not.toMatch(NUMERIC_DAY_MONTH_YEAR);
  });

  it("writes when a scope last changed with the month by name", () => {
    mocks.rows.scopes = { items: [scope(INSTANT)], total: 1 };
    const text = readableText(renderToStaticMarkup(createElement(ScopesTable)));

    expect(text).toContain("expenses:read");
    expect(text).toContain(RENDERED);
    expect(text).not.toMatch(NUMERIC_DAY_MONTH_YEAR);
  });

  it("writes when a resource was updated with the month by name", () => {
    mocks.rows.resource = resource(INSTANT);
    const text = readableText(
      renderToStaticMarkup(createElement(ResourceDetail, { resourceId: "resource-1" })),
    );

    expect(text).toContain("Version 3");
    expect(text).toContain(RENDERED);
    expect(text).not.toMatch(NUMERIC_DAY_MONTH_YEAR);
  });
});
