import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
  viewer: { current: [] as string[] },
}));

// Every surface under test asks for its own query; the mocked key tells the results apart.
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string) => ({ key });
  return {
    useTRPC: () => ({
      admin: {
        resources: {
          create: { mutationOptions: () => ({}) },
          delete: { mutationOptions: () => ({}) },
          get: {
            queryKey: () => ["resource"],
            queryOptions: () => queryOptions("resource"),
          },
          list: { queryOptions: () => queryOptions("resources") },
          refreshSkills: { mutationOptions: () => ({}) },
          update: { mutationOptions: () => ({}) },
        },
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
  useQueryClient: () => ({ getQueryData: vi.fn(), invalidateQueries: vi.fn() }),
}));
// The session is the one fact the row and the page need from outside their own query.
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => ({ data: { user: { email: "alice@example.test", id: "admin-1" } } }),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: mocks.useQueryStates,
}));
// The page's actions and title are portalled into the chrome, which no static render has.
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => (
    <div data-page-actions>{children}</div>
  ),
  HerocrumbsTitle: ({ title }: { title: string }) => <span data-page-title={title} />,
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
// Neither dialog opens while closed, and this test is not about them.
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
// The one button shape that matters here: an href renders as a link, anything else as a button.
vi.mock("@astryxdesign/core/Button", () => ({
  Button: (props: { href?: string; isDisabled?: boolean; label: string }) =>
    props.href ? (
      <a data-link={props.label} href={props.href}>
        {props.label}
      </a>
    ) : (
      <button data-button={`${props.label}:${Boolean(props.isDisabled)}`} type="button" />
    ),
}));

import { ResourceDetail } from "../src/app/admin/resources/resource-detail";
import { ResourcesTable } from "../src/app/admin/resources/resources-table";
import type { ResourceDto } from "../src/server/admin/service";

const catalogStatus = {
  agentCount: 0,
  agents: null,
  appCount: 0,
  apps: null,
  lastAttemptAt: null,
  lastFailureAt: null,
  lastFailureCategory: null,
  lastSuccessfulRefreshAt: null,
  skillCount: 0,
  state: "disabled",
} as const;

const resource = (overrides: Record<string, unknown> = {}) =>
  ({
    appDiscoveryEnabled: false,
    authorizationServer: "https://expenses.example",
    catalogStatus,
    createdAt: "2026-01-01T00:00:00.000Z",
    downstreamClientId: "weldall-cli-at-expenses",
    enabled: true,
    id: "resource-1",
    key: "expenses",
    management: { type: "manual" },
    name: "Expense Service",
    requestPrefixes: ["https://expenses.example/api"],
    resourceIdentifier: "https://expenses.example/api",
    scopeIds: ["scope-1"],
    scopeKeys: ["expenses:read"],
    skillDiscoveryEnabled: false,
    updatedAt: "2026-01-02T00:00:00.000Z",
    version: 3,
    ...overrides,
  }) as unknown as ResourceDto;

const catalogue = [
  { id: "scope-1", key: "expenses:read", description: "Read expenses.", isSystem: false },
  { id: "scope-2", key: "contracts:approve", description: "Approve contracts.", isSystem: false },
];
const detail = resource();
const contractService = resource({
  id: "resource-2",
  key: "contracts",
  name: "Contract Service",
  scopeIds: ["scope-2"],
  scopeKeys: ["contracts:approve"],
});
const expenses = resource();

const query = (data: unknown) => ({ data, error: null, isPending: false });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.viewer.current = [];
  mocks.useQueryStates.mockReturnValue([
    { q: "", page: 1, sort: [{ id: "name", desc: false }] },
    vi.fn(),
  ]);
  mocks.useQuery.mockImplementation((options: { key: string; enabled?: boolean }) => {
    if (options.key === "resource")
      return options.enabled === false ? query(undefined) : query(detail);
    if (options.key === "resources") {
      return query({ items: [contractService, expenses], total: 2 });
    }
    if (options.key === "scopeOptions") return query(catalogue);
    if (options.key === "viewer") {
      return query({
        access: {
          effectiveScopes: mocks.viewer.current.map((key) => ({ assignments: [], key })),
        },
      });
    }
    return query(undefined);
  });
});

// React escapes the ampersand in an href; the copy a reader sees has the plain one.
const decoded = (html: string) => html.replace(/&amp;/g, "&").replace(/&#x27;/g, "'");

describe("the way back from a resource", () => {
  it("links to the list above the form, so leaving the page needs no Cancel", () => {
    const html = decoded(renderToStaticMarkup(<ResourceDetail resourceId="resource-1" />));

    expect(html).toContain('<a data-link="Back to resources" href="/admin/resources">');
    expect(html.indexOf('data-link="Back to resources"')).toBeLessThan(html.indexOf("<form"));
  });

  it("keeps Cancel beside Save and offers the back link as well", () => {
    const html = decoded(renderToStaticMarkup(<ResourceDetail resourceId="resource-1" />));

    // Both lead to the list, and the reader is not left with Cancel as the only way out.
    expect(html.match(/href="\/admin\/resources"/g)).toHaveLength(2);
    expect(html).toContain('data-link="Cancel"');
    expect(html.indexOf('data-link="Back to resources"')).toBeLessThan(
      html.indexOf('data-link="Cancel"'),
    );
  });

  it("offers the same way back while creating a resource", () => {
    const html = decoded(renderToStaticMarkup(<ResourceDetail resourceId={null} />));

    expect(html).toContain('data-link="Back to resources"');
  });
});

describe("a resource row the reader holds no scope on", () => {
  it("names the scopes that would open it and calls the grantable unit a scope", () => {
    const html = decoded(renderToStaticMarkup(<ResourcesTable />));

    expect(html).toContain(
      "You hold none of the scopes Contract Service publishes, so nothing here is open to you yet.",
    );
    // The whole missing set, one unit, in the words the scopes page uses for a grant.
    expect(html).toContain("Grant contracts:approve in scope assignments");
    expect(html).toContain('href="/admin/assignments/new?scope=contracts:approve"');
  });

  it("keeps the grant inside the row it belongs to and off a row the reader can partly reach", () => {
    mocks.viewer.current = ["expenses:read", "weldall:administer"];
    const html = decoded(renderToStaticMarkup(<ResourcesTable />));

    // Contract Service is still locked for this reader, so its grant stays.
    expect(html).toContain("Grant contracts:approve in scope assignments");
    // Expense Service is reachable through one held scope, so it asks for nothing.
    expect(html).not.toContain("Grant expenses:read");
    expect(html).not.toContain("You hold none of the scopes Expense Service publishes");
    expect(html.indexOf("Grant contracts:approve")).toBeLessThan(html.indexOf("Expense Service"));
  });

  it("offers nothing where the reader holds every scope the resource publishes", () => {
    mocks.viewer.current = ["contracts:approve", "expenses:read"];
    const html = decoded(renderToStaticMarkup(<ResourcesTable />));

    expect(html).not.toContain("in scope assignments");
    expect(html).not.toContain("nothing here is open to you yet");
  });
});
