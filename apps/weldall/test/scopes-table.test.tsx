import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  alertDialog: { current: null as null | Record<string, unknown> },
  create: vi.fn(),
  createPending: { current: false },
  deleteMutate: vi.fn(),
  form: { current: null as null | { handleSubmit: () => Promise<void> } },
  machines: [] as Record<string, unknown>[],
  scopes: [] as Record<string, unknown>[],
  toastError: vi.fn(),
}));

vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      scopes: {
        list: { queryOptions: (input: unknown) => ({ input }) },
        create: { mutationOptions: () => ({ mutation: "create" }) },
        update: { mutationOptions: () => ({ mutation: "update" }) },
        delete: { mutationOptions: () => ({ mutation: "delete" }) },
      },
    },
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: { items: mocks.scopes, total: mocks.scopes.length },
    error: null,
    isPending: false,
  }),
  useMutation: (options: { mutation: string }) => ({
    isPending: options.mutation === "create" ? mocks.createPending.current : false,
    mutate: options.mutation === "delete" ? mocks.deleteMutate : vi.fn(),
    mutateAsync: options.mutation === "create" ? mocks.create : vi.fn(async () => {}),
    reset: vi.fn(),
  }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: (fallback: unknown) => fallback }),
  parseAsInteger: { withDefault: (fallback: number) => fallback },
  parseAsString: { withDefault: (fallback: string) => fallback },
  useQueryStates: () => [{ page: 1, q: "", sort: [{ desc: false, id: "key" }] }, vi.fn()],
}));
// The real form keeps its values in effects, which a static render never runs.
// handleSubmit is the single funnel that a click and Enter both reach.
vi.mock("@tanstack/react-form", () => ({
  useForm: (options: {
    defaultValues: Record<string, unknown>;
    onSubmit: (args: { value: Record<string, unknown> }) => Promise<void>;
  }) => {
    const form = {
      Field: ({ children, name }: { children: (field: unknown) => ReactNode; name: string }) =>
        children({
          handleBlur: vi.fn(),
          handleChange: vi.fn(),
          state: { meta: { errors: [], isValid: true }, value: options.defaultValues[name] },
        }),
      Subscribe: ({ children }: { children: (canSubmit: boolean) => ReactNode }) => children(true),
      handleSubmit: () => options.onSubmit({ value: options.defaultValues }),
    };
    mocks.form.current = form;
    return form;
  },
}));
vi.mock("@astryxdesign/core/AlertDialog", () => ({
  AlertDialog: (props: Record<string, unknown>) => {
    mocks.alertDialog.current = props;
    return <div data-action={String(props.actionLabel)}>{String(props.description)}</div>;
  },
}));
vi.mock("@astryxdesign/core/Button", () => ({
  // data-disabled exposes the component's own contract without depending on astryx internals.
  Button: (props: { isDisabled?: boolean; label: string }) => (
    <button
      data-disabled={String(Boolean(props.isDisabled))}
      data-label={props.label}
      type="button"
    >
      {props.label}
    </button>
  ),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: mocks.toastError, success: vi.fn() }),
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HerocrumbsTitle: () => null,
}));
vi.mock("../src/server/machines/service", () => ({
  listMachineClients: async () => mocks.machines,
}));

import ScopesPage from "../src/app/admin/scopes/page";
import {
  DeleteScopeDialog,
  ScopeDialog,
  ScopeHoldersDialog,
  ScopesTable,
} from "../src/app/admin/scopes/scopes-table";

const systemScope = {
  assignmentCount: 1,
  createdAt: "2026-12-08T20:00:00.000Z",
  description: "Administer Weldall scopes and assignments.",
  id: "scope-system",
  isSystem: true,
  key: "weldall:administer",
  management: { type: "manual" },
  updatedAt: "2026-12-08T20:59:00.000Z",
  version: 1,
};
const appScope = {
  ...systemScope,
  assignmentCount: 3,
  description: "Read expenses.",
  id: "scope-app",
  isSystem: false,
  key: "expenses:read",
  version: 7,
};

/** A machine client that holds expenses:read, as the page reads it from the machine list. */
const expenseReader = {
  access: { scopeKeys: ["expenses:read"] },
  id: "machine-client-dev-expenses-reader",
  name: "Development expenses reader",
};

beforeEach(() => {
  mocks.alertDialog.current = null;
  mocks.create.mockReset();
  mocks.create.mockResolvedValue(undefined);
  mocks.createPending.current = false;
  mocks.deleteMutate.mockReset();
  mocks.form.current = null;
  mocks.machines = [];
  mocks.scopes = [];
  mocks.toastError.mockReset();
});

describe("scopes table", () => {
  it("types each row from its system flag", () => {
    mocks.scopes = [systemScope, appScope];
    const html = renderToStaticMarkup(<ScopesTable />);
    expect(html).toContain('aria-label="Type"');
    expect(html).toContain(">System<");
    expect(html).toContain(">Application<");
  });

  it("offers a Delete action on application rows only", () => {
    mocks.scopes = [systemScope, appScope];
    const html = renderToStaticMarkup(<ScopesTable />);
    expect(html).toContain(">Delete expenses:read<");
    expect(html).not.toContain(">Delete weldall:administer<");
  });
});

describe("holder count", () => {
  it("adds the machine clients that hold the scope to the assignments that hold it", () => {
    mocks.scopes = [{ ...appScope, assignmentCount: 1 }];
    const html = renderToStaticMarkup(
      <ScopesTable
        machineHolders={{ "expenses:read": [{ id: expenseReader.id, name: expenseReader.name }] }}
      />,
    );
    expect(html).toContain('aria-label="Show the 2 holders of expenses:read"');
  });

  it("opens the list from a focusable control, not a link that leads nowhere", () => {
    mocks.scopes = [appScope];
    const html = renderToStaticMarkup(<ScopesTable machineHolders={null} />);
    const control = html.match(
      /<button[^>]*aria-label="Show the 3 holders of expenses:read"[^>]*>/,
    )?.[0];
    expect(control).toBeDefined();
    expect(control).toContain('type="button"');
  });

  it("counts the assignments alone when the machine read failed", () => {
    mocks.scopes = [{ ...appScope, assignmentCount: 1 }];
    const html = renderToStaticMarkup(<ScopesTable machineHolders={null} />);
    expect(html).toContain('aria-label="Show the 1 holder of expenses:read"');
  });
});

describe("holder list", () => {
  it("names both kinds of holder: the assignments and the machine clients", () => {
    const html = renderToStaticMarkup(
      <ScopeHoldersDialog
        machines={[{ id: expenseReader.id, name: expenseReader.name }]}
        machinesUnreadable={false}
        onClose={vi.fn()}
        scope={{ ...appScope, assignmentCount: 1 }}
      />,
    );
    expect(html).toContain("Holders of expenses:read");
    // The two lists the sidebar names, and the machine client by name.
    expect(html).toContain("Scope assignments and group assignments (1)");
    expect(html).toContain("Machine clients (1)");
    expect(html).toContain("Development expenses reader");
    expect(html).toContain("/admin/machines/machine-client-dev-expenses-reader");
    expect(html).toContain("/admin/assignments?scope=expenses:read");
    expect(html).toContain("/admin/group-assignments");
  });

  it("says the machine side could not be read instead of printing zero", () => {
    const html = renderToStaticMarkup(
      <ScopeHoldersDialog machines={[]} machinesUnreadable onClose={vi.fn()} scope={appScope} />,
    );
    expect(html).toContain("Machine clients could not be read");
  });

  it("renders nothing while no scope is chosen", () => {
    const html = renderToStaticMarkup(
      <ScopeHoldersDialog
        machines={[]}
        machinesUnreadable={false}
        onClose={vi.fn()}
        scope={null}
      />,
    );
    expect(html).toBe("");
  });
});

describe("scopes page", () => {
  it("reads one scope's count as people and machines", async () => {
    mocks.machines = [expenseReader];
    mocks.scopes = [{ ...appScope, assignmentCount: 1 }];
    const html = renderToStaticMarkup(await ScopesPage());
    expect(html).toContain('aria-label="Show the 2 holders of expenses:read"');
  });

  it("keeps the machine note as the explanation and one name per object", async () => {
    mocks.scopes = [appScope];
    const text = readableText(renderToStaticMarkup(await ScopesPage()));
    // The two names the sidebar uses are split across links, so each fragment is read whole.
    expect(text).toContain("The Held by column counts scope assignments");
    expect(text).toContain("group assignments and machine clients.");
    expect(text).toContain(
      "A machine client holds scopes too, so its grant counts as one holder.",
    );
    expect(text).not.toContain("email assignments");
  });

  it("names the count's column the way its legend entry does", async () => {
    mocks.scopes = [appScope];
    const text = readableText(renderToStaticMarkup(await ScopesPage()));
    // One name per object: the header, the legend entry and the prose all say Held by.
    expect(text.match(/Held by/gu)?.length).toBeGreaterThanOrEqual(3);
    expect(text).not.toContain("Assignments column");
  });
});

describe("delete scope confirmation", () => {
  it("names the scope key and its assignment count, and sends the same payload", () => {
    renderToStaticMarkup(
      <DeleteScopeDialog onClose={vi.fn()} onDeleted={async () => {}} scope={appScope} />,
    );
    const dialog = mocks.alertDialog.current;
    expect(dialog?.actionLabel).toBe("Delete scope");
    expect(String(dialog?.description)).toContain("expenses:read");
    expect(String(dialog?.description)).toContain("3 assignments");
    (dialog?.onAction as () => void)();
    expect(mocks.deleteMutate).toHaveBeenCalledWith({
      expectedVersion: appScope.version,
      id: appScope.id,
    });
  });

  it("uses the singular for one assignment", () => {
    renderToStaticMarkup(
      <DeleteScopeDialog
        onClose={vi.fn()}
        onDeleted={async () => {}}
        scope={{ ...appScope, assignmentCount: 1 }}
      />,
    );
    expect(String(mocks.alertDialog.current?.description)).toContain("from 1 assignment.");
  });

  it("keeps the idle confirmation neutral", () => {
    renderToStaticMarkup(
      <DeleteScopeDialog onClose={vi.fn()} onDeleted={async () => {}} scope={null} />,
    );
    expect(String(mocks.alertDialog.current?.description)).toBe("Delete this scope?");
  });
});

describe("create scope submit", () => {
  it("ignores a second submit while the first create is pending, and closes the dialog once", async () => {
    const pending = deferredCreate();
    mocks.create.mockReturnValue(pending.promise);
    const onClose = vi.fn();
    const onSaved = vi.fn(async () => {});
    renderDialog({ onClose, onSaved });

    const first = submitDialog();
    // A second click, or Enter, before the first create settles.
    const second = submitDialog();
    await second;
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();

    pending.resolve();
    await first;
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("disables the create button while a create is pending", () => {
    mocks.createPending.current = true;
    const html = renderDialog({ onClose: vi.fn(), onSaved: async () => {} });
    expect(createButton(html)).toContain('data-disabled="true"');
  });

  it("keeps the create button enabled while no create is pending", () => {
    const html = renderDialog({ onClose: vi.fn(), onSaved: async () => {} });
    expect(createButton(html)).toContain('data-disabled="false"');
  });
});

function renderDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }) {
  return renderToStaticMarkup(
    <ScopeDialog scope={null} onClose={onClose} onDelete={vi.fn()} onSaved={onSaved} />,
  );
}

function submitDialog() {
  const form = mocks.form.current;
  if (!form) throw new Error("the scope dialog rendered no form");
  return form.handleSubmit();
}

function createButton(html: string) {
  const markup = html.split("<button").find((part) => part.includes('data-label="Create scope"'));
  if (!markup) throw new Error("the scope dialog rendered no Create scope button");
  return markup;
}

function deferredCreate() {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

/** Text as a reader sees it: tags removed, whitespace collapsed. */
function readableText(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
