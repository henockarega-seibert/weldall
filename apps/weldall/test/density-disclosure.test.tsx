import { readFileSync } from "node:fs";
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
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { email: "sam@example.com" } } }) },
}));

import { UsersTable } from "../src/app/admin/users/users-table";

const emptyPage = { data: { items: [], total: 0 }, isPending: false, error: null };

beforeEach(() => {
  mocks.query.mockReturnValue(emptyPage);
});

describe("explainer density", () => {
  it("keeps the users explainer behind a disclosure instead of above the table", () => {
    const html = renderToStaticMarkup(<UsersTable />);
    const detailsAt = html.indexOf("<details");
    const summaryAt = html.indexOf("Where accounts and access come from");
    const explainerAt = html.indexOf("People are not created here");
    const tableAt = html.indexOf("<table");

    expect(detailsAt).toBeGreaterThan(-1);
    expect(summaryAt).toBeGreaterThan(detailsAt);
    expect(explainerAt).toBeGreaterThan(summaryAt);
    expect(tableAt).toBeGreaterThan(detailsAt);
    // The prose sits inside the disclosure, not between the search box and the table.
    expect(html.indexOf("</details>")).toBeGreaterThan(explainerAt);
  });

  it("names the users group kind a group assignment", () => {
    const html = renderToStaticMarkup(<UsersTable />);
    expect(html).toContain("Group assignments grant scopes as well.");
    expect(html).not.toContain("Group membership assignments");
  });

  it("wraps the connections explainer in the same disclosure shape", () => {
    const source = readFileSync(
      "src/app/admin/connections/connections-table.tsx",
      "utf8",
    );
    const detailsAt = source.indexOf("<details");
    const explainerAt = source.indexOf("Each row is one connection");
    expect(detailsAt).toBeGreaterThan(-1);
    expect(explainerAt).toBeGreaterThan(detailsAt);
    expect(source).toContain("What the columns mean");
  });

});
