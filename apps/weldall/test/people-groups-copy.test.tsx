import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GroupAssignmentsPage } from "../src/app/admin/group-assignments/group-assignments-page";
import { GroupProvidersPage } from "../src/app/admin/group-providers/providers-page";
import { UsersTable } from "../src/app/admin/users/users-table";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  tableQuery: { q: "", page: 1, sort: [] as { id: string; desc: boolean }[] },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.query,
  useMutation: () => ({ mutate: vi.fn(), isPending: false, reset: vi.fn(), error: null }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/trpc/react", () => {
  const queryOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        users: { list: { queryOptions } },
        groupProviders: { list: { queryOptions }, delete: { mutationOptions: () => ({}) } },
        groupAssignments: { list: { queryOptions } },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: () => [mocks.tableQuery, vi.fn()],
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

const emptyPage = { data: { items: [], total: 0 }, isPending: false, error: null };
const emptyProviders = { data: [], isPending: false, error: null };
const provider = {
  id: "provider-1",
  key: "company-directory",
  name: "Company directory",
  adapterType: "management-api-v1",
  baseUrl: "https://directory.example.com",
  tenantId: null,
  clientId: null,
  enabled: true,
  version: 1,
  hasToken: true,
  readiness: "READY",
  management: { type: "manual" },
  assignmentCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tableQuery = { q: "", page: 1, sort: [] };
});

describe("people onboarding copy", () => {
  it("says accounts come from a login provider and point at assignments", () => {
    mocks.query.mockReturnValue(emptyPage);

    const html = renderToStaticMarkup(<UsersTable />);
    const text = readableText(html);

    expect(text).toContain(
      "An account appears after the first successful sign-in through a login provider, and it holds no permissions until an email assignment grants scopes to its address.",
    );
    expect(html).toContain('href="/admin/login-providers"');
    expect(html).toContain('href="/admin/assignments/new"');
  });

  it("says administrator rights come from the weldall:administer assignment", () => {
    mocks.query.mockReturnValue(emptyPage);

    const html = renderToStaticMarkup(<UsersTable />);

    expect(readableText(html)).toContain(
      "Administrator rights come from an email assignment that grants weldall:administer, not from the account itself.",
    );
    expect(html).toContain('href="/admin/assignments"');
  });
});

describe("group empty states", () => {
  it("states provider first, then assignment, on the providers page", () => {
    mocks.query.mockReturnValue(emptyProviders);

    const html = renderToStaticMarkup(<GroupProvidersPage />);
    const text = readableText(html);

    expect(text).toContain("Group providers come first.");
    expect(text).toContain(
      "Add the provider that reads groups from the directory, then create a group assignment for each group it should grant.",
    );
    expect(html).toContain('href="/admin/group-assignments/new"');
  });

  it("sends the assignments empty state back to group providers", () => {
    mocks.query.mockReturnValue(emptyPage);

    const html = renderToStaticMarkup(<GroupAssignmentsPage />);
    const text = readableText(html);

    expect(text).toContain("Group assignments need a group provider.");
    expect(text).toContain("the provider that reads those groups has to exist first.");
    expect(html).toContain('href="/admin/group-providers"');
  });

  it("drops the header grid while a group table is empty", () => {
    mocks.query.mockReturnValue(emptyProviders);
    const providers = renderToStaticMarkup(<GroupProvidersPage />);

    mocks.query.mockReturnValue(emptyPage);
    const assignments = renderToStaticMarkup(<GroupAssignmentsPage />);

    for (const html of [providers, assignments]) {
      expect(html).not.toContain("admin-resizable-table");
      expect(html).not.toContain("admin-table-footer");
    }
    expect(providers).not.toContain("Adapter");
    expect(assignments).not.toContain("Group ID");
  });

  it("keeps the table and its header grid once a provider exists", () => {
    mocks.query.mockReturnValue({ data: [provider], isPending: false, error: null });

    const html = renderToStaticMarkup(<GroupProvidersPage />);

    expect(html).toContain("admin-resizable-table");
    expect(html).toContain("Company directory");
    expect(html).not.toContain("Group providers come first.");
  });

  it("keeps the grid when a search matches no assignment", () => {
    mocks.tableQuery = { q: "nothing", page: 1, sort: [] };
    mocks.query.mockReturnValue(emptyPage);

    const html = renderToStaticMarkup(<GroupAssignmentsPage />);

    expect(html).toContain("admin-resizable-table");
    expect(readableText(html)).toContain("No group assignments match this search.");
    expect(readableText(html)).not.toContain("Group assignments need a group provider.");
  });
});

/** Text as a reader sees it: tags removed, whitespace collapsed. */
function readableText(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
