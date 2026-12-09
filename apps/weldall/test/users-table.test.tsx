import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  tableQuery: { q: "", page: 1, sort: [] as { id: string; desc: boolean }[] },
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.query }));
vi.mock("@/trpc/react", () => {
  const queryOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        users: { list: { queryOptions } },
        assignments: { list: { queryOptions } },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: () => [mocks.tableQuery, vi.fn()],
}));

import { UsersTable } from "../src/app/admin/users/users-table";

const emptyPage = { data: { items: [], total: 0 }, isPending: false, error: null };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tableQuery = { q: "", page: 1, sort: [] };
  mocks.query.mockReturnValue(emptyPage);
});

describe("users table scopes column", () => {
  it("names the column for direct scopes rather than scopes in general", () => {
    const html = renderToStaticMarkup(<UsersTable />);

    expect(html).toContain('aria-label="Direct scopes"');
    expect(html).toContain(">Direct scopes<");
  });

  it("says what direct means and what else grants access", () => {
    const text = readableText(renderToStaticMarkup(<UsersTable />));

    expect(text).toContain(
      "Direct scopes are what this person's own email scope assignment grants. Group membership assignments grant scopes as well, and the person's page lists the two together.",
    );
  });

  it("does not point at an Effective access section", () => {
    const text = readableText(renderToStaticMarkup(<UsersTable />));

    expect(text).not.toContain("Effective access");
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
