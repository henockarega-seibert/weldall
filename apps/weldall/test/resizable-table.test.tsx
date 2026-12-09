import { renderToStaticMarkup } from "react-dom/server";
import {
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResizableTable, ResizableTableHeader } from "../src/app/admin/resizable-table";
import { resizeColumnByKey, sortGlyph } from "../src/app/admin/table-state";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.useQuery }));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({ admin: { auditEvents: { list: { queryOptions: () => ({}) } } } }),
}));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: () => ({}) }),
  parseAsInteger: { withDefault: () => ({}) },
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: mocks.useQueryStates,
}));

import { AuditEventsTable } from "../src/app/admin/audit/audit-events-table";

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
    expect(region("aria-label")).toBe("People");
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
    expect(region("aria-label")).toBe("Audit events");
    expect(region("tabindex")).toBe("0");
    expect(html.match(/role="region"/g)).toHaveLength(1);
  });

  it("names the user-scoped table for the section it sits in", () => {
    const html = renderToStaticMarkup(<AuditEventsTable userId="user-1" />);

    expect(html).toMatch(/<table[^>]*aria-label="User audit events"/);
    expect(regionAttributes(html)("aria-label")).toBe("User audit events");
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
    expect(separator("tabindex")).toBe("0");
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
