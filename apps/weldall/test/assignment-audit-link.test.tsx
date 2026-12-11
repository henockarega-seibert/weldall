import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ useQuery: vi.fn(), useQueryStates: vi.fn() }));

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
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/users",
  useRouter: () => ({ push: vi.fn() }),
}));
// The real title writes through an effect, so a static render never sees the prop the page passed;
// render it as the heading it becomes. The action row portals into that header, which no static
// render has, so its children are kept inline.
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HerocrumbsTitle: ({ title }: { title: string }) => <h1 data-page-title={title}>{title}</h1>,
}));
// The users table is its own surface with its own queries; this test compares the two pages' name
// for the object, so the table stands in as a marker.
vi.mock("../src/app/admin/users/users-table", () => ({ UsersTable: () => <p>Users table</p> }));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: mocks.useQueryStates,
}));

import {
  AssignmentsTable,
  assignmentAuditHref,
  unknownScopeNotice,
} from "../src/app/admin/assignments/assignments-table";
import UsersPage from "../src/app/admin/users/page";

const catalogue = [
  { id: "scope-1", key: "expenses:read", description: "Read expenses", isSystem: false },
  { id: "scope-2", key: "weldall:login", description: "Sign in to Weldall", isSystem: true },
  { id: "scope-3", key: "weldall:statistics", description: "See statistics", isSystem: true },
];
// The keys the deployment in the capture defined, where `weldall:nope` had no typo of itself.
const capturedCatalogue = [
  { id: "scope-1", key: "expenses:read", description: "Read expenses", isSystem: false },
  { id: "scope-2", key: "weldall:iac", description: "Manage IaC", isSystem: true },
  { id: "scope-3", key: "weldall:mcp", description: "Use MCP", isSystem: true },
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
const loadedAssignments = { data: { items: [ada, bob], total: 2 }, isPending: false, error: null };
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
} = {}) {
  mocks.useQueryStates.mockReturnValue([{ ...noSearch, scope }, vi.fn()]);
  mocks.useQuery.mockImplementation((options: { key: string }) =>
    options.key === "scopes" ? scopes : loadedAssignments,
  );
  return renderToStaticMarkup(<AssignmentsTable />);
}

describe("an assignment row opens its audit history", () => {
  it("links each row to the log filtered by that address", () => {
    const html = renderAssignments();

    expect(html).toContain('href="/admin/audit?actorEmail=ada%40example.com"');
    expect(html).toContain('aria-label="Audit history for ada@example.com"');
    expect(html).toContain(">Audit history</span>");
  });

  it("gives every row its own link, not one link for the table", () => {
    const html = renderAssignments();

    expect(html.match(/href="\/admin\/audit\?actorEmail=/g)).toHaveLength(2);
    expect(html).toContain('href="/admin/audit?actorEmail=bob%40example.com"');
  });

  it("encodes an address whose characters need it", () => {
    expect(assignmentAuditHref("a+b@example.com")).toBe(
      "/admin/audit?actorEmail=a%2Bb%40example.com",
    );
  });
});

describe("the assignment object has one name", () => {
  it("names it a scope assignment wherever the table introduces it", () => {
    const html = renderAssignments();

    expect(html).toContain(">Create scope assignment</span>");
    expect(html).toContain('aria-label="Scope assignment pages"');
    expect(html).toContain('aria-label="Scope assignments, scrollable"');
    expect(bareAssignmentNames(html)).toEqual([]);
  });

  it("uses the name the users page uses", () => {
    const assignments = readableText(renderAssignments());
    const users = readableText(renderToStaticMarkup(<UsersPage />));

    expect(users).toContain("A scope assignment can be created");
    expect(bareAssignmentNames(assignments)).toEqual([]);
    expect(bareAssignmentNames(users)).toEqual([]);
  });

  it("flags the name the table must not fall back to", () => {
    // The scan is only worth running if it catches the wording this ticket retires.
    expect(bareAssignmentNames("<p>Create an assignment to grant scopes.</p>")).toEqual([
      "an assignment",
    ]);
  });
});

describe("a nearest scope key is named only when one is near", () => {
  it("keeps a key one edit away from a catalogue key", () => {
    expect(unknownScopeNotice("weldall:logn", ["expenses:read", "weldall:login"])).toEqual({
      key: "weldall:logn",
      nearest: "weldall:login",
    });
  });

  it("names no key when the closest one is three edits away", () => {
    // `weldall:nope` is not a typo of `weldall:mcp`; the capture showed the page claiming it was.
    expect(unknownScopeNotice("weldall:nope", ["weldall:iac", "weldall:mcp"])).toEqual({
      key: "weldall:nope",
      nearest: null,
    });
  });

  it("names no key when nothing in the catalogue is close", () => {
    expect(unknownScopeNotice("billing:invoice", ["expenses:read", "weldall:login"])).toEqual({
      key: "billing:invoice",
      nearest: null,
    });
  });

  it("says only that the key is unknown when no key is near", () => {
    const status = statusLine(
      renderAssignments({
        scope: "weldall:nope",
        scopes: {
          data: { items: capturedCatalogue, total: capturedCatalogue.length },
          isPending: false,
          error: null,
        },
      }),
    );

    expect(status).toContain("weldall:nope is not a scope in this deployment.");
    expect(status).not.toContain("The nearest key is");
    expect(status).toContain('href="/admin/scopes"');
  });

  it("still offers a close key and the filtered list it leads to", () => {
    const status = statusLine(renderAssignments({ scope: "weldall:logn" }));

    expect(status).toContain("The nearest key is");
    expect(status).toContain('href="/admin/assignments?scope=weldall:login"');
    expect(status).toContain(">weldall:login</span></a>");
  });
});

/**
 * Every name the surface gives the object, with the word before it, so a bare "assignment" is
 * distinguishable from the "scope assignment" the pages agree on.
 */
function bareAssignmentNames(html: string): string[] {
  return [...readableText(html).matchAll(/(\w+\s+)?assignments?/gi)]
    .filter((match) => !/^(scope|group)\s/i.test(match[0]))
    .map((match) => match[0].trim());
}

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

/** The live region is the status line, so everything before the table is what it announces. */
function statusLine(html: string) {
  const start = html.indexOf('<div aria-live="polite"');
  const end = html.indexOf("<table");
  if (start === -1 || end === -1 || end < start) throw new Error("no status line before the table");
  return html.slice(start, end);
}
