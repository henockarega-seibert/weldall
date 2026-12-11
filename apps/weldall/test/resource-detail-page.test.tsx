import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type DialogProps = {
  actionLabel: string;
  description: string;
  isOpen: boolean;
  onAction: () => void;
  onOpenChange: (open: boolean) => void;
  title: string;
};

const mocks = vi.hoisted(() => ({
  pathname: { current: "/admin/resources/resource-1" },
  pending: { current: false },
  resource: { current: null as Record<string, unknown> | null },
  titles: [] as string[],
  // What the form's own Subscribe selectors read while the page renders.
  formState: {
    current: { canSubmit: true, values: {} as Record<string, unknown> },
  },
  onSubmit: {
    current: null as null | ((args: { value: Record<string, unknown> }) => Promise<unknown>),
  },
  mutateAsync: vi.fn(),
  // The confirmation each AlertDialog was rendered with, by title.
  dialogs: {} as Record<string, DialogProps>,
}));

// Static rendering keeps its initial state, so a test opens a dialog by seeding the page's own.
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof React>();
  return { ...react, useState: vi.fn(react.useState) };
});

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
    mutate: mocks.mutateAsync,
    mutateAsync: mocks.mutateAsync,
    reset: vi.fn(),
  }),
  useQueryClient: () => ({ getQueryData: vi.fn(), invalidateQueries: vi.fn() }),
}));
// The real form keeps its values in effects, which a static render never runs.
vi.mock("@tanstack/react-form", () => ({
  useForm: (options: {
    defaultValues: Record<string, unknown>;
    onSubmit: (args: { value: Record<string, unknown> }) => Promise<unknown>;
  }) => {
    mocks.onSubmit.current = options.onSubmit;
    return {
      Field: ({ children, name }: { children: (field: unknown) => ReactNode; name: string }) =>
        children({
          handleBlur: vi.fn(),
          handleChange: vi.fn(),
          state: {
            meta: { errors: [], isValid: true },
            value: mocks.formState.current.values[name],
          },
        }),
      Subscribe: ({
        children,
        selector,
      }: {
        children: (selected: unknown) => ReactNode;
        selector: (state: typeof mocks.formState.current) => unknown;
      }) => children(selector(mocks.formState.current)),
      handleSubmit: vi.fn(),
      reset: vi.fn(),
    };
  },
}));
vi.mock("@astryxdesign/core/AlertDialog", () => ({
  AlertDialog: (props: DialogProps) => {
    mocks.dialogs[props.title] = props;
    return props.isOpen ? (
      <section data-action={props.actionLabel} data-dialog={props.title}>
        {props.description}
      </section>
    ) : null;
  },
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
    HerocrumbsActions: ({ children }: { children: React.ReactNode }) => (
      <div data-page-actions>{children}</div>
    ),
    HerocrumbsTitle: ({ title }: { title: string }) => {
      mocks.titles.push(title);
      return <span data-page-title={title} />;
    },
  };
});

import { AdminPageChrome, applyDocumentTitle } from "../src/app/_components/herocrumbs";
import { ResourceDetail, repointChange } from "../src/app/admin/resources/resource-detail";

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

const formValues = () => ({
  agentDiscoveryEnabled: false,
  appDiscoveryEnabled: false,
  authorizationServer: "https://expenses.example",
  downstreamClientId: "weldall-cli-at-expenses",
  enabled: true,
  key: "expenses",
  name: "Expense Service",
  requestPrefixes: "https://expenses.example/api",
  resourceIdentifier: "https://expenses.example/api",
  scopeIds: [],
  skillDiscoveryEnabled: false,
});

beforeEach(() => {
  mocks.pending.current = false;
  mocks.resource.current = resource();
  mocks.titles.length = 0;
  mocks.dialogs = {};
  mocks.formState.current = { canSubmit: true, values: formValues() };
  mocks.onSubmit.current = null;
  mocks.mutateAsync.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const render = () => renderToStaticMarkup(<ResourceDetail resourceId="resource-1" />);

// The apostrophes React escapes in markup, back to the copy as it reads on screen.
const copy = (html: string) => html.replace(/&#x27;/g, "'");

const dialog = (title: string): DialogProps => {
  const props = mocks.dialogs[title];
  if (!props) throw new Error(`the page rendered no ${title} dialog`);
  return props;
};

const repointRequest = (overrides: Partial<ReturnType<typeof formValues>> = {}) => {
  const value = { ...formValues(), ...overrides };
  const description = repointChange(resource(), value);
  if (!description) throw new Error("the overrides are not a repoint");
  return { description, value };
};

/** Renders the page with its repoint confirmation open, as accepting a submit would. */
const renderRepoint = (request: ReturnType<typeof repointRequest>) => {
  vi.mocked(React.useState)
    .mockReturnValueOnce([false, vi.fn()])
    .mockReturnValueOnce([request, vi.fn()]);
  return render();
};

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

describe("the resource page's action row", () => {
  it("saves, then cancels, then offers delete after a separator, all below the form", () => {
    const html = render();
    const formEnd = html.indexOf("</form>");
    const save = html.indexOf('data-button="Save resource:');
    const cancel = html.indexOf('data-button="Cancel:');
    const separator = html.indexOf('role="separator"');
    const remove = html.indexOf('data-button="Delete resource:');
    expect(formEnd).toBeGreaterThan(-1);
    expect(save).toBeGreaterThan(formEnd);
    expect(cancel).toBeGreaterThan(save);
    expect(separator).toBeGreaterThan(cancel);
    expect(remove).toBeGreaterThan(separator);
  });

  it("offers no delete and no separator while creating a resource", () => {
    const html = renderToStaticMarkup(<ResourceDetail resourceId={null} />);
    expect(html).toContain('data-button="Create resource:');
    expect(html).not.toContain('data-button="Delete resource:');
    expect(html).not.toContain('role="separator"');
  });
});

describe("the fields a resource is fixed to", () => {
  it("says why the resource key and the identifier cannot be edited", () => {
    const html = render();
    expect(html).toContain(
      "The key names this resource in the CLI, in IaC files and in audit events. It is fixed once the resource exists.",
    );
    expect(html).toContain(
      "The identifier is the audience every token for this resource is minted for. It is fixed once the resource exists.",
    );
    // Both reasons ride on the control, so a keyboard and a screen reader reach them.
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(2);
  });
});

describe("the two client ids", () => {
  it("says which side owns the downstream client id, and that a machine client id is another object", () => {
    const html = copy(render());
    expect(html).toContain(
      "The OAuth client that tokens for this resource are minted for. It is registered at the authorization server above, so that server's administrator owns it and its settings.",
    );
    expect(html).toContain(
      "A machine client ID is a different object: it is owned by this deployment, registered here under Machine clients, and names the machine that authenticates to Weldall with its own key.",
    );
  });

  it("says where that client is registered when it describes the authorization server", () => {
    const html = copy(render());
    expect(html).toContain(
      "Where this resource's tokens are minted, and where the downstream client below is registered.",
    );
    expect(html).toContain("That server's administrator owns the client");
  });
});

describe("repointing a resource", () => {
  it("opens the delete path's confirmation, naming what the change breaks", () => {
    renderRepoint(repointRequest({ authorizationServer: "https://other.example" }));
    const repoint = dialog("Repoint resource?");
    expect(repoint.isOpen).toBe(true);
    expect(repoint.actionLabel).toBe("Repoint resource");
    expect(copy(repoint.description)).toContain(
      "Changing the authorization server from https://expenses.example to https://other.example changes where tokens are minted and exchanged.",
    );
    expect(copy(repoint.description)).toContain(
      "Every connection and every token already issued against Expense Service stops working until each client is reconfigured and reconnected.",
    );
    // The same confirmation shape the delete path uses, not a second one-off mechanism.
    expect(Object.keys(repoint).sort()).toEqual(Object.keys(dialog("Delete resource?")).sort());
  });

  it("names both ids when both move", () => {
    renderRepoint(
      repointRequest({
        authorizationServer: "https://other.example",
        downstreamClientId: "weldall-cli-at-other",
      }),
    );
    const description = copy(dialog("Repoint resource?").description);
    expect(description).toContain(
      "the authorization server from https://expenses.example to https://other.example",
    );
    expect(description).toContain(
      "the downstream client ID from weldall-cli-at-expenses to weldall-cli-at-other",
    );
  });

  it("saves the repointed values once the confirmation is accepted", async () => {
    renderRepoint(repointRequest({ downstreamClientId: "weldall-cli-at-other" }));
    dialog("Repoint resource?").onAction();
    await vi.waitFor(() =>
      expect(mocks.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          downstreamClientId: "weldall-cli-at-other",
          id: "resource-1",
          expectedVersion: 3,
        }),
      ),
    );
  });

  it("saves nothing when the confirmation is cancelled", () => {
    renderRepoint(repointRequest({ authorizationServer: "https://other.example" }));
    dialog("Repoint resource?").onOpenChange(false);
    expect(mocks.mutateAsync).not.toHaveBeenCalled();
  });

  it("keeps the confirmation closed while both values still match the saved resource", () => {
    render();
    expect(dialog("Repoint resource?").isOpen).toBe(false);
  });

  it("asks before it saves a repoint, and saves an ordinary change without asking", async () => {
    render();
    const submit = mocks.onSubmit.current;
    expect(submit).not.toBeNull();
    mocks.formState.current.values.authorizationServer = "https://other.example";
    await submit!({ value: mocks.formState.current.values });
    expect(mocks.mutateAsync).not.toHaveBeenCalled();
    mocks.formState.current.values.authorizationServer = "https://expenses.example";
    mocks.formState.current.values.name = "Expense Service 2";
    await submit!({ value: mocks.formState.current.values });
    expect(mocks.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Expense Service 2" }),
    );
  });
});
