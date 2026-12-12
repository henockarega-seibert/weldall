import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AssignmentDetail } from "../src/app/admin/assignments/assignment-detail";
import { ResourcesTable } from "../src/app/admin/resources/resources-table";
import { ScopeKey } from "../src/app/_components/scope-key";
import type { ResourceDto } from "../src/server/admin/service";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
  searchParams: { current: new URLSearchParams() },
}));

// Every surface under test asks for its own query; the mocked key is what tells the results apart.
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string) => ({ key });
  return {
    useTRPC: () => ({
      admin: {
        assignments: {
          delete: { mutationOptions: () => ({}) },
          get: { queryOptions: () => queryOptions("assignment") },
          replace: { mutationOptions: () => ({}) },
        },
        resources: { list: { queryOptions: () => queryOptions("resources") } },
        scopes: { options: { queryOptions: () => queryOptions("scopeOptions") } },
        users: { get: { queryOptions: () => queryOptions("viewer") } },
      },
    }),
  };
});
vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.useQuery,
  useMutation: () => ({
    error: null,
    isPending: false,
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    reset: vi.fn(),
  }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
// The picker is answered for the signed-in administrator, so the session is the one fact the
// resource row needs from outside its own query.
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { id: "admin-1" } } }) },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => mocks.searchParams.current,
}));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: mocks.useQueryStates,
}));
// Both surfaces portal their actions into the page header, which no static render has.
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
// The confirmation dialog is not what this test is about, and it opens nothing while closed.
vi.mock("@astryxdesign/core/AlertDialog", () => ({ AlertDialog: () => null }));
// A static render never runs the form's effects, so the values it would hold are supplied here.
vi.mock("@tanstack/react-form", () => ({
  useForm: (options: { defaultValues: Record<string, unknown> }) => {
    const state = { canSubmit: true, values: options.defaultValues };
    return {
      Field: ({ children, name }: { children: (field: unknown) => ReactNode; name: string }) =>
        children({
          handleBlur: vi.fn(),
          handleChange: vi.fn(),
          name,
          state: { meta: { errors: [], isValid: true }, value: state.values[name] },
        }),
      Subscribe: ({
        children,
        selector,
      }: {
        children: (selected: unknown) => ReactNode;
        selector: (value: typeof state) => unknown;
      }) => children(selector(state)),
      handleSubmit: vi.fn(),
      reset: vi.fn(),
    };
  },
}));

// The deployment's catalogue: two scopes on one resource, one on another, one on none.
const catalogue = [
  { id: "scope-1", key: "expenses:read", description: "Read expenses.", isSystem: false },
  { id: "scope-2", key: "expenses:write", description: "Write expenses.", isSystem: false },
  { id: "scope-3", key: "weldall:login", description: "Sign in to Weldall.", isSystem: true },
  { id: "scope-4", key: "contracts:approve", description: "Approve contracts.", isSystem: false },
];
const expenseService = {
  id: "resource-1",
  key: "expenses",
  name: "Expense Service",
  resourceIdentifier: "https://expenses.example.com/api",
  authorizationServer: "https://auth.example.com",
  downstreamClientId: "weldall",
  enabled: true,
  skillDiscoveryEnabled: false,
  agentDiscoveryEnabled: false,
  appDiscoveryEnabled: false,
  catalogStatus: null,
  version: 1,
  scopeIds: ["scope-1", "scope-2"],
  scopeKeys: ["expenses:read", "expenses:write"],
  requestPrefixes: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  management: { type: "manual" },
} as unknown as ResourceDto;
const welddall = {
  ...expenseService,
  id: "resource-2",
  key: "weldall",
  name: "Weldall",
  scopeIds: ["scope-3"],
  scopeKeys: ["weldall:login"],
} as ResourceDto;
const resources = {
  data: { items: [expenseService, welddall], total: 2 },
  error: null,
  isPending: false,
};
const scopeOptions = { data: catalogue, error: null, isPending: false };
// The administrator holds one of the two scopes Expense Service publishes.
const viewer = {
  data: { access: { effectiveScopes: [{ key: "expenses:read", assignments: [] }] } },
  error: null,
  isPending: false,
};
const noAssignment = { data: undefined, error: null, isPending: false };

/** The keys a surface marked held, in the order it printed them. */
function heldKeys(html: string): string[] {
  return [...html.matchAll(/data-held="true" data-scope-key="([^"]+)"/g)].map(
    (match) => match[1] ?? "",
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.searchParams.current = new URLSearchParams();
  mocks.useQueryStates.mockReturnValue([
    { q: "", page: 1, sort: [{ id: "name", desc: false }] },
    vi.fn(),
  ]);
  mocks.useQuery.mockImplementation((options: { key: string; enabled?: boolean }) => {
    if (options.key === "resources") return resources;
    if (options.key === "scopeOptions") return scopeOptions;
    if (options.key === "viewer") return options.enabled === false ? noAssignment : viewer;
    return noAssignment;
  });
});

describe("scope key presentation", () => {
  it("prints the key, its meaning, its resource and whether the reader holds it", () => {
    const held = renderToStaticMarkup(
      <ScopeKey
        description="Read expenses."
        held
        resource="Expense Service"
        scopeKey="expenses:read"
      />,
    );
    expect(held).toContain("expenses:read");
    expect(held).toContain("Read expenses.");
    expect(held).toContain("Expense Service publishes this scope.");
    expect(held).toContain("Held");
    expect(held).toContain('data-held="true"');

    const notHeld = renderToStaticMarkup(
      <ScopeKey
        description="Approve contracts."
        held={false}
        resource={null}
        scopeKey="contracts:approve"
      />,
    );
    expect(notHeld).toContain("contracts:approve");
    expect(notHeld).toContain("Approve contracts.");
    expect(notHeld).toContain("No resource publishes this scope.");
    expect(notHeld).toContain("Not held");
    expect(notHeld).toContain('data-held="false"');
  });
});

describe("resource row", () => {
  it("names which of the resource's scopes the reader holds, with each key's meaning", () => {
    const html = renderToStaticMarkup(<ResourcesTable />);

    expect(html).toContain("expenses:read");
    expect(html).toContain("Read expenses.");
    expect(html).toContain("expenses:write");
    expect(html).toContain("Write expenses.");
    // One held key, named, rather than one word saying the resource is reachable at all.
    expect(heldKeys(html)).toEqual(["expenses:read"]);
    expect(html).toContain('data-held="false" data-scope-key="expenses:write"');
    expect(html).toContain("Expense Service publishes this scope.");
  });
});

describe("assignment picker", () => {
  it("shows every scope key with its description and its resource, grouped by resource", () => {
    const html = renderToStaticMarkup(<AssignmentDetail assignmentId={null} />);

    expect(html).toContain("Expense Service");
    expect(html).toContain("Weldall");
    expect(html).toContain("Scopes no resource publishes");

    // Each key carries its own sentence rather than standing bare in a list of thirty.
    expect(html).toContain("expenses:read");
    expect(html).toContain("Read expenses.");
    expect(html).toContain("expenses:write");
    expect(html).toContain("Write expenses.");
    expect(html).toContain("weldall:login");
    expect(html).toContain("Sign in to Weldall.");
    expect(html).toContain("contracts:approve");
    expect(html).toContain("Approve contracts.");

    // Grouped: a resource's heading comes before its own keys, and the unattached group is last.
    // The keys are read from their last occurrence because the page's own copy names one of them.
    const expenseHeading = html.indexOf("Expense Service</h4>");
    const welddallHeading = html.indexOf("Weldall</h4>");
    const unattachedHeading = html.indexOf("Scopes no resource publishes</h4>");
    expect(expenseHeading).toBeGreaterThan(-1);
    expect(welddallHeading).toBeGreaterThan(expenseHeading);
    expect(unattachedHeading).toBeGreaterThan(welddallHeading);
    expect(html.lastIndexOf("expenses:read")).toBeGreaterThan(expenseHeading);
    expect(html.lastIndexOf("expenses:read")).toBeLessThan(welddallHeading);
    expect(html.lastIndexOf("weldall:login")).toBeGreaterThan(welddallHeading);
    expect(html.lastIndexOf("weldall:login")).toBeLessThan(unattachedHeading);
    expect(html.lastIndexOf("contracts:approve")).toBeGreaterThan(unattachedHeading);
  });

  it("marks the scopes a grant link preselected as held", () => {
    mocks.searchParams.current = new URLSearchParams("scope=expenses:read");

    const html = renderToStaticMarkup(<AssignmentDetail assignmentId={null} />);

    expect(heldKeys(html)).toEqual(["expenses:read"]);
  });
});
