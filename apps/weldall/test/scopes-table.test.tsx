import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  alertDialog: { current: null as null | Record<string, unknown> },
  deleteMutate: vi.fn(),
  scopes: [] as Record<string, unknown>[],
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
    isPending: false,
    mutate: options.mutation === "delete" ? mocks.deleteMutate : vi.fn(),
    mutateAsync: vi.fn(),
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
vi.mock("@astryxdesign/core/AlertDialog", () => ({
  AlertDialog: (props: Record<string, unknown>) => {
    mocks.alertDialog.current = props;
    return <div data-action={String(props.actionLabel)}>{String(props.description)}</div>;
  },
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { DeleteScopeDialog, ScopesTable } from "../src/app/admin/scopes/scopes-table";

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

beforeEach(() => {
  mocks.alertDialog.current = null;
  mocks.deleteMutate.mockReset();
  mocks.scopes = [];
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
    expect(html).toContain(">Delete<");
    expect(html).toContain('aria-label="Delete expenses:read"');
    expect(html).not.toContain('aria-label="Delete weldall:administer"');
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
