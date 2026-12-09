import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pathname: { current: "/admin/resources/resource-1" },
  pending: { current: false },
  resource: { current: null as Record<string, unknown> | null },
  titles: [] as string[],
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname.current,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      resources: {
        create: { mutationOptions: () => ({ mutation: "create" }) },
        delete: { mutationOptions: () => ({ mutation: "delete" }) },
        get: {
          queryKey: () => ["resource"],
          queryOptions: () => ({ query: "resource" }),
        },
        refreshSkills: { mutationOptions: () => ({ mutation: "refresh" }) },
        update: { mutationOptions: () => ({ mutation: "update" }) },
      },
      scopes: { options: { queryOptions: () => ({ query: "scopes" }) } },
    },
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { enabled?: boolean; query: string }) =>
    options.query === "resource"
      ? {
          data:
            options.enabled === false || mocks.pending.current ? undefined : mocks.resource.current,
          error: null,
          isPending: mocks.pending.current,
        }
      : { data: [], error: null, isPending: false },
  useMutation: () => ({
    isPending: false,
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    reset: vi.fn(),
  }),
  useQueryClient: () => ({ getQueryData: vi.fn(), invalidateQueries: vi.fn() }),
}));
// The real form keeps its values in effects, which a static render never runs.
vi.mock("@tanstack/react-form", () => ({
  useForm: (options: { defaultValues: Record<string, unknown> }) => {
    const values = options.defaultValues;
    return {
      Field: ({
        children,
        name,
      }: {
        children: (field: unknown) => ReactNode;
        name: string;
      }) =>
        children({
          handleBlur: vi.fn(),
          handleChange: vi.fn(),
          state: { meta: { errors: [], isValid: true }, value: values[name] },
        }),
      Subscribe: ({ children }: { children: (canSubmit: boolean) => ReactNode }) =>
        children(true),
      handleSubmit: vi.fn(),
      reset: vi.fn(),
    };
  },
}));
vi.mock("@astryxdesign/core/AlertDialog", () => ({
  AlertDialog: (props: { description: string; title: string }) => (
    <section data-dialog={props.title}>{props.description}</section>
  ),
}));
vi.mock("@astryxdesign/core/Button", () => ({
  Button: (props: { isDisabled?: boolean; label: string }) => (
    <button data-button={`${props.label}:${Boolean(props.isDisabled)}`} type="button" />
  ),
}));
vi.mock("@astryxdesign/core/MultiSelector", () => ({
  MultiSelector: (props: { label: string }) => <div data-multiselector={props.label} />,
}));
vi.mock("@astryxdesign/core/Switch", () => ({
  Switch: (props: { label: string; value: boolean }) => (
    <div data-switch={`${props.label}:${props.value}`} />
  ),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
// Keep the real title mechanism; only make the herocrumb's title and action slots visible in markup.
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/app/_components/herocrumbs")>();
  return {
    ...actual,
    HerocrumbsActions: ({ children }: { children: ReactNode }) => (
      <div data-page-actions>{children}</div>
    ),
    HerocrumbsTitle: ({ title }: { title: string }) => {
      mocks.titles.push(title);
      return <span data-page-title={title} />;
    },
  };
});

import { AdminPageChrome, applyDocumentTitle } from "../src/app/_components/herocrumbs";
import { ResourceDetail } from "../src/app/admin/resources/resource-detail";

const status = {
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
};

const resource = (overrides: Record<string, unknown> = {}) => ({
  appDiscoveryEnabled: false,
  authorizationServer: "https://expenses.example",
  catalogStatus: status,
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
  updatedAt: "2026-01-02T00:00:00.000Z",
  version: 3,
  ...overrides,
});

beforeEach(() => {
  mocks.pending.current = false;
  mocks.resource.current = resource();
  mocks.titles.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const render = () => renderToStaticMarkup(<ResourceDetail resourceId="resource-1" />);

describe("resource page identity", () => {
  it("names the open resource and puts that name before every action", () => {
    const html = render();
    const titleIndex = html.indexOf('data-page-title="Expense Service"');
    const actionsIndex = html.indexOf("data-page-actions");
    expect(titleIndex).toBeGreaterThan(-1);
    expect(actionsIndex).toBeGreaterThan(titleIndex);
  });

  it("leaves the name as the page's only heading", () => {
    // The name was an h2 below the action bar; the herocrumb now owns it.
    expect(render()).not.toContain("<h2");
  });

  it("fills the admin chrome's single h1 from the title the page hands it", () => {
    const html = renderToStaticMarkup(
      <AdminPageChrome>
        <p>page</p>
      </AdminPageChrome>,
    );
    expect(html.match(/<h1/g)).toHaveLength(1);
    // The actions slot the page fills sits after the heading, so the name reads first.
    expect(html.indexOf("</h1>")).toBeLessThan(html.indexOf("herocrumbs-actions"));
  });

  it("writes the resource name to the tab", () => {
    render();
    vi.stubGlobal("document", { title: "" });
    applyDocumentTitle(mocks.titles.at(-1) ?? "");
    expect(document.title).toBe("Expense Service: Weldall");
  });

  it("titles the create page and the loading state without inventing a resource", () => {
    expect(renderToStaticMarkup(<ResourceDetail resourceId={null} />)).toContain(
      'data-page-title="Create resource"',
    );
    mocks.pending.current = true;
    const html = render();
    expect(html).toContain('data-page-title="Resource"');
    expect(html).toContain("Loading resource…");
  });
});

describe("discovery on the resource page", () => {
  it("says the resources table reports this state and cannot change it", () => {
    const html = render();
    expect(html).toContain(
      "Skill discovery, Agent discovery and App discovery columns report the state shown here",
    );
    expect(html).toContain("cannot change it");
  });

  it("offers the three switches that set discovery", () => {
    const html = render();
    for (const label of [
      "Discover skills from this resource",
      "Discover agents from this resource",
      "Discover apps from this resource",
    ])
      expect(html).toContain(`data-switch="${label}:`);
  });

  it("reports the state and disables the reload while discovery is off", () => {
    const html = render();
    expect(html).toContain("Skill discovery: Disabled");
    expect(html).toContain('data-button="Reload skills:true"');
  });

  it("shows what a side found and enables the reload once it is on", () => {
    mocks.resource.current = resource({
      catalogStatus: { ...status, skillCount: 2, state: "fresh" },
      skillDiscoveryEnabled: true,
    });
    const html = render();
    expect(html).toContain("Skill discovery: Fresh");
    expect(html).toContain("Discovered skills: 2");
    expect(html).toContain('data-button="Reload skills:false"');
  });
});
