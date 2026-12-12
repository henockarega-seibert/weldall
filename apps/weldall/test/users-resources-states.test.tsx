import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  canViewStatistics: vi.fn(),
  effectiveScopesFor: vi.fn(),
  findResources: vi.fn(),
  getLogoUrls: vi.fn(),
  getSession: vi.fn(),
  isAdminEmail: vi.fn(),
  query: vi.fn(),
  redirect: vi.fn(),
  requireAdminUser: vi.fn(),
  tableQuery: { page: 1, q: "", sort: [] as { desc: boolean; id: string }[] },
}));

const viewer = "viewer@example.com";

// The users page reads two queries; the key tells the mocked results apart.
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string) => ({ key });
  return {
    useTRPC: () => ({
      admin: {
        assignments: { list: { queryOptions: () => queryOptions("assignments") } },
        users: { list: { queryOptions: () => queryOptions("users") } },
      },
    }),
  };
});
vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.query }));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: () => [mocks.tableQuery, vi.fn()],
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

// Two resources: the viewer holds one CRM scope and none of the expense service's.
const resources = [
  {
    key: "crm",
    name: "Customer CRM",
    resourceIdentifier: "https://crm.example.test/api",
    scopes: [{ scope: { key: "crm:read", description: "Read customer records." } }],
  },
  {
    key: "expenses",
    name: "Expense Service",
    resourceIdentifier: "https://expenses.example.test/api",
    scopes: [
      { scope: { key: "expenses:read", description: "Read expense reports." } },
      { scope: { key: "expenses:submit", description: "Submit expense reports." } },
    ],
  },
];

vi.mock("@weldall/db", () => ({
  db: { downstreamResource: { findMany: mocks.findResources } },
}));
vi.mock("@/server/policy/resources", () => ({
  effectiveScopesFor: mocks.effectiveScopesFor,
}));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/branding", () => ({ getEffectiveCliLogoUrls: mocks.getLogoUrls }));
vi.mock("@/server/admin/service", () => ({
  isAdminEmail: mocks.isAdminEmail,
  requireAdminUser: mocks.requireAdminUser,
}));
vi.mock("@/server/statistics/access", () => ({
  canViewStatistics: mocks.canViewStatistics,
}));
vi.mock("@/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("@/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children?: React.ReactNode }) => <header>{children}</header>,
}));

import { UsersTable } from "../src/app/admin/users/users-table";
import ResourcesPage from "../src/app/resources/page";

const person = {
  createdAt: "2026-01-01T00:00:00.000Z",
  email: "carol@example.test",
  emailVerified: true,
  id: "user-carol",
  name: "Carol Fixture",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.canViewStatistics.mockReset().mockResolvedValue(false);
  mocks.effectiveScopesFor.mockReset().mockResolvedValue(["crm:read"]);
  mocks.findResources.mockReset().mockResolvedValue(resources);
  mocks.getLogoUrls.mockReset().mockResolvedValue({ dark: "", light: "" });
  mocks.getSession.mockReset().mockResolvedValue({ user: { email: viewer, id: "user-viewer" } });
  mocks.isAdminEmail.mockReset().mockResolvedValue(false);
  // A reader who cannot grant: the guard the page asks refuses.
  mocks.requireAdminUser.mockReset().mockRejectedValue(new Error("FORBIDDEN"));
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.tableQuery = { page: 1, q: "", sort: [] };
  mocks.query.mockImplementation((options: { key: string }) => {
    if (options.key === "users") {
      return { data: { items: [person], total: 1 }, error: null, isPending: false };
    }
    if (options.key === "assignments") {
      return {
        data: { items: [{ email: person.email, scopes: ["weldall:login"] }], total: 1 },
        error: null,
        isPending: false,
      };
    }
    return { data: undefined, error: null, isPending: false };
  });
});

/** One row's "Your access" cell: the surface the availability claim has to hold on. */
function accessCell(html: string, key: string): string {
  const start = html.indexOf(`id="directory-row-${key}"`);
  if (start < 0) throw new Error(`no row ${key} in the resources table`);
  const cells = html.slice(start, html.indexOf("</tr>", start)).split("<td");
  return cells[cells.length - 1] ?? "";
}

/** The count line a table announces, from the live region that holds it. */
function statusLine(html: string): string {
  const match = html.match(/<div[^>]*role="status"[^>]*>([\s\S]*?)<\/div>/);
  if (!match) throw new Error("no status region in the table");
  return match[1] ?? "";
}

/** Text as a reader sees it: tags removed, escapes undone, whitespace collapsed. */
function readableText(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function renderResourcesPage() {
  return renderToStaticMarkup(await ResourcesPage({ searchParams: Promise.resolve({}) }));
}

describe("S12: the users table explains what a person can open", () => {
  it("shows the explanation of how access arrives without a click", () => {
    const html = renderToStaticMarkup(<UsersTable />);
    const start = html.indexOf("<details");
    const body = html.slice(start, html.indexOf("</details>", start));

    // A collapsed disclosure is the defect: the captured page showed the heading and no body.
    expect(html.slice(start, html.indexOf(">", start))).toContain("open");
    expect(body).toContain("Where accounts and access come from");
  });

  it("states that group assignments grant scopes too, and where the whole set is", () => {
    const html = renderToStaticMarkup(<UsersTable />);
    const text = readableText(html);

    // The column answers for direct scopes alone, so the visible sentence has to name the rest.
    expect(text).toContain("Group assignments grant scopes as well.");
    expect(text).toContain(
      "The person's page lists the two together in its Access section, on the Scopes tab.",
    );
    expect(text).toContain(
      "Direct scopes are what this person's own email scope assignment grants.",
    );
  });
});

describe("S13: a locked resource row branches on what the reader can do", () => {
  it("tells a reader who can grant nothing about asking an administrator", async () => {
    mocks.requireAdminUser.mockResolvedValue({ email: "admin@example.test", id: "user-admin" });
    mocks.isAdminEmail.mockResolvedValue(true);

    const cell = accessCell(await renderResourcesPage(), "expenses");

    expect(cell).toContain("Locked");
    expect(cell).toContain("You administer this");
    expect(cell).toContain("Grant");
    // The reader is the administrator they would otherwise be sent to.
    expect(cell).not.toContain("Ask an administrator to grant them.");
  });

  it("keeps the ask sentence and offers no grant to a reader who cannot grant", async () => {
    const cell = accessCell(await renderResourcesPage(), "expenses");

    expect(cell).toContain("Locked");
    expect(cell).toContain(
      "You do not hold the scopes this resource requires. Ask an administrator to grant them.",
    );
    expect(cell).not.toContain("Grant");
  });
});

describe("S55: one shape for the count line", () => {
  it("prints the same supporting line on the users page and the resources page", async () => {
    const usersLine = statusLine(renderToStaticMarkup(<UsersTable />));
    const resourcesLine = statusLine(await renderResourcesPage());

    // The wording comes from one helper, so the only difference is the noun and the number.
    expect(readableText(usersLine)).toMatch(/^\d+ (?:person|people) in total\.$/);
    expect(readableText(resourcesLine)).toMatch(/^\d+ (?:resource|resources) in total\.$/);
    // The same component carries it, not an empty-state paragraph on one page and text on the other.
    for (const line of [usersLine, resourcesLine]) {
      expect(line).toContain('data-type="supporting"');
      expect(line).toContain('data-color="secondary"');
      expect(line).not.toContain("directory-table-empty");
    }
  });
});
