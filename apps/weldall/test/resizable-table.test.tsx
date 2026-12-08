import { renderToStaticMarkup } from "react-dom/server";
import {
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { describe, expect, it } from "vitest";
import { ResizableTableHeader } from "../src/app/admin/resizable-table";
import { resizeColumnByKey, sortGlyph } from "../src/app/admin/table-state";

type Person = { name: string; email: string };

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
    <table>
      <ResizableTableHeader table={table} />
    </table>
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
