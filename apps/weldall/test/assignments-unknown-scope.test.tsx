import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AssignmentsTable,
  unknownScopeNotice,
} from "../src/app/admin/assignments/assignments-table";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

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
// The table asks for its own query and, when a scope filter is set, the catalogue it checks the
// key against; the mocked key is what tells the two results apart.
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string) => ({ key });
  return {
    useTRPC: () => ({
      admin: {
        assignments: { list: { queryOptions: () => queryOptions("assignments") } },
        scopes: { list: { queryOptions: () => queryOptions("scopes") } },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
// The real action row portals into the page header, which no static render has; keep its children.
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: mocks.useQueryStates,
}));

// The deployment's catalogue: /admin/scopes lists these keys and nothing else.
const catalogue = [
  { id: "scope-1", key: "expenses:read", description: "Read expenses", isSystem: false },
  { id: "scope-2", key: "weldall:login", description: "Sign in to Weldall", isSystem: true },
  { id: "scope-3", key: "weldall:statistics", description: "See statistics", isSystem: true },
];
const ada = {
  id: "assignment-1",
  email: "ada@example.com",
  scopes: ["expenses:read"],
  version: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  management: { type: "manual" },
};
const bob = { ...ada, id: "assignment-2", email: "bob@example.com", scopes: ["weldall:login"] };
const loadedAssignments = {
  data: { items: [ada, bob], total: 2 },
  isPending: false,
  error: null,
};
const wholeCatalogue = {
  data: { items: catalogue, total: catalogue.length },
  isPending: false,
  error: null,
};
const noSearch = { q: "", page: 1, sort: [{ id: "email", desc: false }] };

beforeEach(() => {
  vi.clearAllMocks();
});

function renderAssignments({
  scope,
  scopes = wholeCatalogue,
}: {
  scope?: string;
  scopes?: unknown;
}) {
  mocks.useQueryStates.mockReturnValue([{ ...noSearch, scope }, vi.fn()]);
  mocks.useQuery.mockImplementation((options: { key: string }) =>
    options.key === "scopes" ? scopes : loadedAssignments,
  );
  return renderToStaticMarkup(<AssignmentsTable />);
}

describe("an unknown scope key in the assignments filter", () => {
  it("names the key as unknown instead of as a scope nobody holds", () => {
    const status = statusLine(renderAssignments({ scope: "weldall:nope" }));

    expect(status).toContain("weldall:nope is not a scope in this deployment.");
    expect(status).toContain("0 of 2 scope assignments that hold weldall:nope.");
  });

  it("names no nearest key when every catalogue key is far, and still links the catalogue", () => {
    const status = statusLine(renderAssignments({ scope: "weldall:nope" }));

    expect(status).not.toContain("The nearest key is");
    expect(status).not.toContain('href="/admin/assignments?scope=weldall:login"');
    expect(status).not.toContain(">weldall:login</span></a>");
    expect(status).toContain('href="/admin/scopes"');
  });

  it("leaves a key the catalogue defines as a plain holder count", () => {
    const status = statusLine(renderAssignments({ scope: "expenses:read" }));

    expect(status).toContain("1 of 2 scope assignments that hold expenses:read.");
    expect(status).not.toContain("is not a scope in this deployment");
  });

  it("keeps the quoted key when the catalogue is larger than the one page it reads", () => {
    const status = statusLine(
      renderAssignments({
        scope: "weldall:nope",
        scopes: { data: { items: catalogue, total: 250 }, isPending: false, error: null },
      }),
    );

    expect(status).toContain("0 of 2 scope assignments that hold weldall:nope.");
    expect(status).not.toContain("is not a scope in this deployment");
  });
});

describe("unknownScopeNotice", () => {
  it("names no nearest key when the closest catalogue key is too far to be a typo", () => {
    expect(unknownScopeNotice("weldall:nope", ["expenses:read", "weldall:login"])).toEqual({
      key: "weldall:nope",
      nearest: null,
    });
  });

  it("returns null for a key the catalogue defines", () => {
    expect(unknownScopeNotice("weldall:login", ["expenses:read", "weldall:login"])).toBeNull();
  });

  it("returns null when there is no catalogue to check the key against", () => {
    expect(unknownScopeNotice("weldall:nope", [])).toBeNull();
    expect(unknownScopeNotice(null, ["weldall:login"])).toBeNull();
  });
});

/** The live region is the status line, so everything before the table is what it announces. */
function statusLine(html: string) {
  const start = html.indexOf('<div aria-live="polite"');
  const end = html.indexOf("<table");
  if (start === -1 || end === -1 || end < start) throw new Error("no status line before the table");
  return html.slice(start, end);
}
