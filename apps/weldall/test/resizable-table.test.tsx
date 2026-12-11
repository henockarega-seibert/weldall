import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ResizableTable,
  ResizableTableHeader,
  tableResultCountText,
} from "../src/app/admin/resizable-table";
import { resizeColumnByKey, sortGlyph } from "../src/app/admin/table-state";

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
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      auditEvents: { list: { queryOptions: () => ({ key: "audit" }) } },
      scopes: {
        list: { queryOptions: () => ({ key: "scopes" }) },
        delete: { mutationOptions: () => ({}) },
      },
      users: { list: { queryOptions: () => ({ key: "users" }) } },
      managed: { connections: { queryOptions: () => ({ key: "connections" }) } },
      skills: {
        list: { queryOptions: () => ({ key: "skills" }) },
        sources: { queryOptions: () => ({ key: "sources" }) },
      },
      resources: { list: { queryOptions: () => ({ key: "resources" }) } },
    },
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: () => ({}) }),
  parseAsInteger: { withDefault: () => ({}) },
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: mocks.useQueryStates,
}));

import { AuditEventsTable } from "../src/app/admin/audit/audit-events-table";
import { ConnectionsTable } from "../src/app/admin/connections/connections-table";
import { ResourcesTable } from "../src/app/admin/resources/resources-table";
import { ScopesTable } from "../src/app/admin/scopes/scopes-table";
import { SkillsTable } from "../src/app/admin/skills/skills-table";
import { UsersTable } from "../src/app/admin/users/users-table";

type Person = { name: string; email: string };

const noQueryState = {
  from: "",
  to: "",
  eventType: "",
  outcome: "",
  actorEmail: "",
  page: 1,
  sort: [{ id: "occurredAt", desc: true }],
};
const noScopeFilters = { page: 1, q: "", sort: [{ id: "key", desc: false }] };
const noUserFilters = { page: 1, q: "", sort: [{ id: "createdAt", desc: true }] };
const noConnectionFilters = { search: "", status: "", connector: "", access: "" };
const noSkillFilters = { q: "", source: "", page: 1, sort: [{ id: "title", desc: false }] };
const noResourceFilters = { q: "", page: 1, sort: [{ id: "name", desc: false }] };

function emptyResult() {
  return { data: { items: [], total: 0 }, error: null, isPending: false };
}

function resultOf(total: number) {
  return { data: { items: [], total }, error: null, isPending: false };
}

type HeaderCell = {
  attribute: (name: string) => string | undefined;
  content: string;
  // What a screen reader gets from the cell body: aria-hidden glyphs are skipped.
  accessibleText: string;
};

const columns: ColumnDef<Person>[] = [
  { accessorKey: "name", header: "Name", size: 200, minSize: 100, maxSize: 300 },
  { accessorKey: "email", header: "Email", size: 240, minSize: 120, maxSize: 400 },
  { id: "actions", header: "Actions", enableSorting: false, size: 80, minSize: 60, maxSize: 120 },
];

function Header({ sorting }: { sorting: SortingState }) {
  const table = useReactTable({
    data: [{ name: "Ada", email: "ada@example.test" }],
    columns,
    state: { sorting },
    getCoreRowModel: getCoreRowModel(),
    enableColumnResizing: true,
  });
  return (
    <ResizableTable name="People">
      <ResizableTableHeader table={table} />
    </ResizableTable>
  );
}

function renderHeaders(sorting: SortingState = []) {
  return headerCells(renderToStaticMarkup(<Header sorting={sorting} />));
}

function headerCells(html: string) {
  return [...html.matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th>/g)].map((match) => {
    const content = match[2] ?? "";
    return {
      attribute: attributeReader(match[1] ?? ""),
      content,
      accessibleText: text(content),
    };
  });
}

function attributeReader(attributes: string) {
  return (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1];
}

/** Every aria-label a role=group element carries, so a table still wrapped in one is visible here. */
function groupLabels(html: string) {
  return [...html.matchAll(/<[a-z]+\b([^>]*)>/g)]
    .map((match) => match[1] ?? "")
    .filter((attributes) => /\brole="group"/.test(attributes))
    .map((attributes) => attributeReader(attributes)("aria-label") ?? "");
}

function regionAttributes(html: string) {
  const attributes = [...html.matchAll(/<div\b([^>]*)>/g)]
    .map((match) => match[1] ?? "")
    .find((candidate) => candidate.includes('role="region"'));
  if (attributes === undefined) throw new Error("no table region");
  return attributeReader(attributes);
}

function text(html: string) {
  return html
    .replace(/<span[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/span>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function at(cells: HeaderCell[], index: number) {
  const found = cells[index];
  if (found === undefined) throw new Error(`no header cell at index ${index}`);
  return found;
}

function resizer(content: string, label: string) {
  const attributes = [...content.matchAll(/<div\b([^>]*)>/g)]
    .map((match) => match[1] ?? "")
    .find((candidate) => candidate.includes(`aria-label="Resize ${label} column"`));
  if (attributes === undefined) throw new Error(`no resize separator for ${label}`);
  return attributeReader(attributes);
}

function buttonText(content: string) {
  const match = /<button\b[^>]*>([\s\S]*?)<\/button>/.exec(content);
  return match ? text(match[1] ?? "") : null;
}

describe("resizable table name", () => {
  it("names the table element itself and keeps column header semantics", () => {
    const html = renderToStaticMarkup(<Header sorting={[]} />);
    const cells = headerCells(html);

    expect(html).toMatch(/<table[^>]*aria-label="People"/);
    expect(cells.map((each) => each.attribute("scope"))).toEqual(["col", "col", "col"]);
    expect(cells.map((each) => each.attribute("aria-label"))).toEqual(["Name", "Email", "Actions"]);
  });

  it("wraps the table in a named region that keyboard users can reach", () => {
    const html = renderToStaticMarkup(<Header sorting={[]} />);
    const region = regionAttributes(html);

    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("People, scrollable");
    expect(region("tabindex")).toBe("0");
    expect(region("class")).toBe("directory-table-viewport");
    expect(html.match(/role="region"/g)).toHaveLength(1);
  });

  it("keeps the named table inside the region that scrolls it", () => {
    const html = renderToStaticMarkup(<Header sorting={[]} />);
    const inside = /<div\b[^>]*role="region"[^>]*>([\s\S]*)<\/div>/.exec(html)?.[1] ?? "";

    expect(inside).toMatch(/^<table\b[^>]*aria-label="People"/);
    expect(inside).toContain("</table>");
  });

  it("passes the table's own attributes through unchanged", () => {
    const html = renderToStaticMarkup(
      <ResizableTable className="admin-resizable-table" name="People" style={{ width: 320 }}>
        <tbody />
      </ResizableTable>,
    );

    expect(html).toContain('class="admin-resizable-table"');
    expect(html).toContain("width:320px");
  });
});

describe("audit table name and count announcement", () => {
  beforeEach(() => {
    mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
    mocks.useQuery.mockReturnValue({
      data: { items: [], total: 0 },
      error: null,
      isPending: false,
    });
  });

  it("names the audit table on the table element", () => {
    const html = renderToStaticMarkup(<AuditEventsTable />);

    expect(html).toMatch(/<table[^>]*aria-label="Audit events"/);
    expect(html).toContain('aria-label="Occurred"');
  });

  it("makes the audit table a named region keyboard users can scroll", () => {
    const html = renderToStaticMarkup(<AuditEventsTable />);
    const region = regionAttributes(html);

    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("Audit events, scrollable");
    expect(region("tabindex")).toBe("0");
    expect(html.match(/role="region"/g)).toHaveLength(1);
  });

  it("names the user-scoped table for the section it sits in", () => {
    const html = renderToStaticMarkup(<AuditEventsTable userId="user-1" />);

    expect(html).toMatch(/<table[^>]*aria-label="User audit events"/);
    expect(regionAttributes(html)("aria-label")).toBe("User audit events, scrollable");
  });

  it("announces the result count in a polite live region", () => {
    const html = renderToStaticMarkup(<AuditEventsTable />);

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("0 audit events in total.");
  });

  it("re-announces the count as matching the active filters", () => {
    mocks.useQueryStates.mockReturnValue([
      { ...noQueryState, eventType: "id_jag.issued" },
      vi.fn(),
    ]);
    mocks.useQuery.mockReturnValue({
      data: { items: [], total: 3 },
      error: null,
      isPending: false,
    });

    const html = renderToStaticMarkup(<AuditEventsTable />);

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("3 audit events match these filters.");
    expect(html).not.toContain("3 audit events in total.");
  });
});

describe("table result count text", () => {
  it("names the unit and says whether a filter is narrowing the table", () => {
    expect(tableResultCountText(476, false, { one: "scope", many: "scopes" })).toBe(
      "476 scopes in total.",
    );
    expect(tableResultCountText(1, false, { one: "person", many: "people" })).toBe(
      "1 person in total.",
    );
    expect(tableResultCountText(3, true, { one: "scope", many: "scopes" })).toBe(
      "3 scopes match these filters.",
    );
    expect(tableResultCountText(1, true, { one: "person", many: "people" })).toBe(
      "1 person matches these filters.",
    );
  });
});

describe("scopes table name and count announcement", () => {
  beforeEach(() => {
    mocks.useQueryStates.mockReturnValue([noScopeFilters, vi.fn()]);
    mocks.useQuery.mockReturnValue(emptyResult());
  });

  it("names the scopes table and the region that scrolls it", () => {
    const html = renderToStaticMarkup(<ScopesTable />);
    const region = regionAttributes(html);

    expect(html).toMatch(/<table[^>]*aria-label="Admin scopes"/);
    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("Admin scopes, scrollable");
    expect(region("tabindex")).toBe("0");
    expect(region("class")).toBe("directory-table-viewport");
    expect(html.match(/role="region"/g)).toHaveLength(1);
  });

  it("announces the scope count above the table in a polite live region", () => {
    mocks.useQuery.mockReturnValue(resultOf(12));
    const html = renderToStaticMarkup(<ScopesTable />);

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("12 scopes in total.");
    expect(html.indexOf('role="status"')).toBeLessThan(html.indexOf('role="region"'));
  });

  it("re-announces the count as matching the active search", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noScopeFilters, q: "expenses" }, vi.fn()]);
    mocks.useQuery.mockReturnValue(resultOf(2));
    const html = renderToStaticMarkup(<ScopesTable />);

    expect(html).toContain("2 scopes match these filters.");
    expect(html).not.toContain("2 scopes in total.");
  });
});

describe("users table name and count announcement", () => {
  beforeEach(() => {
    mocks.useQueryStates.mockReturnValue([noUserFilters, vi.fn()]);
    mocks.useQuery.mockReturnValue(emptyResult());
  });

  it("names the users table and the region that scrolls it", () => {
    const html = renderToStaticMarkup(<UsersTable />);
    const region = regionAttributes(html);

    expect(html).toMatch(/<table[^>]*aria-label="Users"/);
    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("Users, scrollable");
    expect(region("tabindex")).toBe("0");
    expect(region("class")).toBe("directory-table-viewport");
    expect(html.match(/role="region"/g)).toHaveLength(1);
  });

  it("announces the person count above the table in a polite live region", () => {
    mocks.useQuery.mockReturnValue(resultOf(1));
    const html = renderToStaticMarkup(<UsersTable />);

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("1 person in total.");
    expect(html.indexOf('role="status"')).toBeLessThan(html.indexOf('role="region"'));
  });

  it("re-announces the count as matching the active search", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noUserFilters, q: "ada" }, vi.fn()]);
    mocks.useQuery.mockReturnValue(resultOf(4));
    const html = renderToStaticMarkup(<UsersTable />);

    expect(html).toContain("4 people match these filters.");
    expect(html).not.toContain("4 people in total.");
  });
});

describe("resizable table header", () => {
  it("names every header cell with its plain column label", () => {
    const cells = renderHeaders();

    expect(cells.map((each) => each.attribute("aria-label"))).toEqual(["Name", "Email", "Actions"]);
    expect(cells.map((each) => each.accessibleText)).toEqual(["Name", "Email", "Actions"]);
  });

  it("keeps the resize separators out of the header name and reachable by keyboard", () => {
    const name = at(renderHeaders(), 0);
    const separator = resizer(name.content, "Name");

    expect(separator("aria-label")).toBe("Resize Name column");
    expect(separator("tabindex")).toBe("-1");
    expect(name.accessibleText).toBe("Name");
  });

  it("carries sort state in aria-sort and hides the glyph from assistive technology", () => {
    expect([sortGlyph(false), sortGlyph("asc"), sortGlyph("desc")]).toEqual([null, "↑", "↓"]);

    const ascending = renderHeaders([{ id: "name", desc: false }]);
    expect(ascending.map((each) => each.attribute("aria-sort"))).toEqual([
      "ascending",
      undefined,
      undefined,
    ]);
    expect(at(ascending, 0).content).toContain('<span aria-hidden="true"> ↑</span>');
    expect(at(ascending, 0).accessibleText).toBe("Name");

    const descending = renderHeaders([{ id: "email", desc: true }]);
    expect(descending.map((each) => each.attribute("aria-sort"))).toEqual([
      undefined,
      "descending",
      undefined,
    ]);
    expect(at(descending, 1).content).toContain('<span aria-hidden="true"> ↓</span>');
    expect(at(descending, 1).accessibleText).toBe("Email");
  });

  it("exposes sortable headers as buttons named with the plain label", () => {
    const cells = renderHeaders([{ id: "name", desc: false }]);

    expect(buttonText(at(cells, 0).content)).toBe("Name");
    expect(buttonText(at(cells, 2).content)).toBeNull();
  });

  it("moves the separator with the keyboard and clamps it to the column limits", () => {
    const limits = { minSize: 100, maxSize: 300 };

    expect(resizeColumnByKey("ArrowRight", 200, false, limits)).toBe(208);
    expect(resizeColumnByKey("ArrowLeft", 200, false, limits)).toBe(192);
    expect(resizeColumnByKey("ArrowRight", 200, true, limits)).toBe(224);
    expect(resizeColumnByKey("ArrowLeft", 200, true, limits)).toBe(176);
    expect(resizeColumnByKey("Home", 200, false, limits)).toBe(100);
    expect(resizeColumnByKey("End", 200, false, limits)).toBe(300);
    expect(resizeColumnByKey("ArrowRight", 296, false, limits)).toBe(300);
    expect(resizeColumnByKey("ArrowLeft", 104, false, limits)).toBe(100);
    expect(resizeColumnByKey("a", 200, false, limits)).toBeNull();
  });
});

type ConnectionFixture = Record<string, unknown>;

function connectionRow(overrides: ConnectionFixture): ConnectionFixture {
  return {
    id: "connection-1",
    name: "Connection",
    accountName: "account",
    accessMode: "SCOPED",
    key: "connection-key",
    owner: { name: "Alice", email: "alice@example.test" },
    connectorKey: "atlassian",
    status: "READY",
    enabled: true,
    hasCredential: true,
    connectorEnabled: true,
    grantedScopes: [],
    scopeLabels: {},
    useScopes: [],
    management: { type: "manual" },
    lastUsedAt: null,
    ...overrides,
  };
}

describe("connections table name and count announcement", () => {
  const rows = [
    connectionRow({ id: "connection-1", name: "Team Atlassian", key: "team-bot" }),
    connectionRow({
      id: "connection-2",
      name: "Personal mailbox",
      accessMode: "OWNER_ONLY",
      accountName: "alice@example.test",
    }),
  ];

  beforeEach(() => {
    mocks.useQueryStates.mockReturnValue([noConnectionFilters, vi.fn()]);
    mocks.useQuery.mockReset();
    mocks.useQuery.mockImplementation(() => ({ data: rows, error: null, isPending: false }));
  });

  it("names the table and the region that scrolls it, without a local group wrapper", () => {
    const html = renderToStaticMarkup(<ConnectionsTable />);
    const region = regionAttributes(html);

    expect(html).toMatch(/<table[^>]*aria-label="User connections table"/);
    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("User connections table, scrollable");
    expect(region("tabindex")).toBe("0");
    expect(region("class")).toBe("directory-table-viewport");
    expect(html.match(/role="region"/g)).toHaveLength(1);
    expect(groupLabels(html)).not.toContain("User connections table");
  });

  it("announces the shown and read count in a polite live region above the table", () => {
    const html = renderToStaticMarkup(<ConnectionsTable />);

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("2 of 2 connections shown.");
    expect(html.indexOf('role="status"')).toBeLessThan(html.indexOf('role="region"'));
  });

  it("keeps both figures when a filter narrows the page", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noConnectionFilters, search: "team" }, vi.fn()]);
    const html = renderToStaticMarkup(<ConnectionsTable />);

    expect(html).toContain("1 of 2 connections shown.");
  });
});

describe("skills table name and count announcement", () => {
  beforeEach(() => {
    mocks.useQueryStates.mockReturnValue([noSkillFilters, vi.fn()]);
    mocks.useQuery.mockReset();
    mocks.useQuery.mockImplementation((options: { key?: string } = {}) =>
      options.key === "sources"
        ? { data: [], error: null, isPending: false }
        : { data: { items: [], total: 12 }, error: null, isPending: false },
    );
  });

  it("names the table and the region that scrolls it, without a local group wrapper", () => {
    const html = renderToStaticMarkup(<SkillsTable />);
    const region = regionAttributes(html);

    expect(html).toMatch(/<table[^>]*aria-label="Skills table"/);
    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("Skills table, scrollable");
    expect(region("tabindex")).toBe("0");
    expect(region("class")).toBe("directory-table-viewport");
    expect(html.match(/role="region"/g)).toHaveLength(1);
    expect(groupLabels(html)).not.toContain("Skills table");
  });

  it("announces the skill count above the table in a polite live region", () => {
    const html = renderToStaticMarkup(<SkillsTable />);

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("12 skills in total.");
    expect(html.indexOf('role="status"')).toBeLessThan(html.indexOf('role="region"'));
  });

  it("re-announces the count as matching the active filters", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noSkillFilters, source: "resource-1" }, vi.fn()]);
    const html = renderToStaticMarkup(<SkillsTable />);

    expect(html).toContain("12 skills match these filters.");
    expect(html).not.toContain("12 skills in total.");
  });
});

describe("resources table name and count announcement", () => {
  beforeEach(() => {
    mocks.useQueryStates.mockReturnValue([noResourceFilters, vi.fn()]);
    mocks.useQuery.mockReset();
    mocks.useQuery.mockImplementation(() => ({
      data: { items: [], total: 1 },
      error: null,
      isPending: false,
    }));
  });

  it("names the table and the region that scrolls it, without a local group wrapper", () => {
    const html = renderToStaticMarkup(<ResourcesTable />);
    const region = regionAttributes(html);

    expect(html).toMatch(/<table[^>]*aria-label="Resources table"/);
    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("Resources table, scrollable");
    expect(region("tabindex")).toBe("0");
    expect(region("class")).toBe("directory-table-viewport");
    expect(html.match(/role="region"/g)).toHaveLength(1);
    expect(groupLabels(html)).not.toContain("Resources table");
  });

  it("announces the resource count above the table in a polite live region", () => {
    const html = renderToStaticMarkup(<ResourcesTable />);

    expect(html).toMatch(/<div[^>]*aria-live="polite"[^>]*role="status"/);
    expect(html).toContain("1 resource in total.");
    expect(html.indexOf('role="status"')).toBeLessThan(html.indexOf('role="region"'));
  });

  it("re-announces the count as matching the active search", () => {
    mocks.useQueryStates.mockReturnValue([{ ...noResourceFilters, q: "wiki" }, vi.fn()]);
    const html = renderToStaticMarkup(<ResourcesTable />);

    expect(html).toContain("1 resource matches these filters.");
    expect(html).not.toContain("1 resource in total.");
  });
});

describe("row click and the scroll viewport", () => {
  it("does not treat the viewport's tab stop as an interactive target", () => {
    // The viewport is a tab stop; matching [tabindex] made every cell count as
    // interactive and the row click that opens the editor never fired.
    const source = readFileSync(
      new URL("../src/app/admin/resizable-table.tsx", import.meta.url),
      "utf8",
    );
    expect(source).not.toContain("[tabindex]");
  });
});
