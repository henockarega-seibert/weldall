"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import type { Table as TanStackTable } from "@tanstack/react-table";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { TableHeader, TableHeaderCell, TableRow } from "@astryxdesign/core/Table";
import { sortGlyph, resizeColumnByKey } from "./table-state";

/**
 * Whether the column resize separators are in the tab order. They start out of it: a twelve
 * column table otherwise puts twelve stops between its first row and its filter box. A keyboard
 * user turns them on from the table's own menu, which is one stop.
 */
const KeyboardColumnResize = createContext(false);

/**
 * A body row's first cell names the row, so it is a row header. The header's own look and its
 * no-wrap are taken off it, so it reads and wraps like the cells beside it.
 */
export const rowHeaderStyle = {
  color: "inherit",
  fontWeight: "inherit",
  overflowWrap: "break-word",
  whiteSpace: "normal",
} as const;

/**
 * The range a column can actually reach. A column that declares no maxSize is bounded by the
 * table's own width, not by the library's Number.MAX_SAFE_INTEGER, so the announced maximum and
 * what End does are the same number. The library fills an undeclared maxSize with that sentinel
 * itself, so it has to be read as undeclared.
 */
export function columnResizeBounds(
  columnDef: { maxSize?: number; minSize?: number },
  tableSize: number,
): { maxSize: number; minSize: number } {
  const minSize = columnDef.minSize ?? 20;
  const declared = columnDef.maxSize ?? tableSize;
  const maxSize = declared >= Number.MAX_SAFE_INTEGER ? tableSize : declared;
  return { maxSize: Math.max(minSize, maxSize), minSize };
}

export function isInteractiveTableTarget(
  target: EventTarget | null,
  currentTarget: EventTarget | null,
) {
  if (!(target instanceof Element) || !(currentTarget instanceof Element)) return false;
  // The tabindex attribute is deliberately not matched: the scroll viewport
  // itself is a tab stop, so matching it would make every cell in the table
  // count as an interactive target and the row click that opens the editor
  // would never fire.
  const interactive = target.closest(
    'a, button, input, select, textarea, [role="button"], [role="link"]',
  );
  return interactive !== null && interactive !== currentTarget;
}

type TableRowActionProps =
  | { children: ReactNode; href: string; label: string; onActivate?: never; expanded?: never }
  | {
      children: ReactNode;
      href?: never;
      label: string;
      onActivate: () => void;
      expanded?: boolean;
    };

export function TableRowAction(props: TableRowActionProps) {
  const className = "admin-table-row-action";
  return "href" in props ? (
    <a aria-label={props.label} className={className} href={props.href}>
      {props.children}
    </a>
  ) : (
    <button
      aria-expanded={props.expanded}
      aria-label={props.label}
      className={className}
      onClick={props.onActivate}
      type="button"
    >
      {props.children}
    </button>
  );
}

type ResizableTableProps = Omit<ComponentPropsWithoutRef<"table">, "aria-label"> & {
  name: string;
  status?: ReactNode;
};

export { tableResultCountText } from "./table-count";

// Mirrors the public directory table: the scroll container is a named region and
// a tab stop, so a keyboard user can scroll it, and the table carries the name
// too, so table navigation announces which table it is. The status line above it
// is the live region that announces what a filter left behind, and the menu beside
// it holds the switches that would otherwise cost a tab stop per column.
export function ResizableTable({ children, name, status, ...props }: ResizableTableProps) {
  const [keyboardResize, setKeyboardResize] = useState(false);
  return (
    <KeyboardColumnResize.Provider value={keyboardResize}>
      <div className="flex items-center gap-2">
        {status ? (
          <div aria-live="polite" className="min-h-[1.25rem]" role="status">
            {status}
          </div>
        ) : null}
        <div className="ml-auto shrink-0">
          <DropdownMenu
            button={{
              icon: <ColumnOptionsIcon />,
              isIconOnly: true,
              label: `${name} options`,
              size: "sm",
              variant: "ghost",
            }}
            items={[
              {
                label: keyboardResize
                  ? "Resize columns with the keyboard, on"
                  : "Resize columns with the keyboard, off",
                onClick: () => setKeyboardResize((on) => !on),
              },
            ]}
          />
        </div>
      </div>
      <div
        aria-label={`${name}, scrollable`}
        className="directory-table-viewport"
        role="region"
        tabIndex={0}
      >
        <table aria-label={name} {...props}>
          {children}
        </table>
      </div>
    </KeyboardColumnResize.Provider>
  );
}

function ColumnOptionsIcon() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      <rect height="16" rx="2" width="18" x="3" y="4" />
      <path d="M9 4v16M15 4v16" />
    </svg>
  );
}

export function ResizableTableHeader<T>({ table }: { table: TanStackTable<T> }) {
  const keyboardResize = useContext(KeyboardColumnResize);
  const tableSize = table.getTotalSize();
  return (
    <TableHeader>
      {table.getHeaderGroups().map((headerGroup) => (
        <TableRow key={headerGroup.id} isHeaderRow>
          {headerGroup.headers.map((header) => {
            const sorted = header.column.getIsSorted();
            const label = String(header.column.columnDef.header ?? "");
            const bounds = columnResizeBounds(header.column.columnDef, tableSize);
            const glyph = sortGlyph(sorted);
            return (
              <TableHeaderCell
                key={header.id}
                className="relative"
                scope="col"
                // The cell is named by its label alone; the resize separator names itself.
                aria-label={label}
                aria-sort={sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined}
                style={{ width: header.getSize() }}
              >
                {header.column.getCanSort() ? (
                  <button
                    className="w-full border-0 bg-transparent p-0 pr-2 text-left font-[inherit] text-inherit"
                    onClick={header.column.getToggleSortingHandler()}
                    type="button"
                  >
                    {label}
                    {glyph ? <span aria-hidden="true">{` ${glyph}`}</span> : null}
                  </button>
                ) : (
                  <span className="pr-2">{label}</span>
                )}
                {header.column.getCanResize() ? (
                  <div
                    aria-label={`Resize ${label} column`}
                    aria-orientation="vertical"
                    aria-valuemax={bounds.maxSize}
                    aria-valuemin={bounds.minSize}
                    aria-valuenow={Math.min(
                      bounds.maxSize,
                      Math.max(bounds.minSize, header.getSize()),
                    )}
                    className="admin-table-resizer"
                    data-resizing={header.column.getIsResizing() ? "true" : undefined}
                    onDoubleClick={() => header.column.resetSize()}
                    onKeyDown={(event) => {
                      const nextSize = resizeColumnByKey(
                        event.key,
                        header.getSize(),
                        event.shiftKey,
                        bounds,
                      );
                      if (nextSize === null) return;
                      event.preventDefault();
                      table.setColumnSizing((current) => ({
                        ...current,
                        [header.column.id]: nextSize,
                      }));
                    }}
                    onMouseDown={header.getResizeHandler()}
                    onTouchStart={header.getResizeHandler()}
                    role="separator"
                    tabIndex={keyboardResize ? 0 : -1}
                  />
                ) : null}
              </TableHeaderCell>
            );
          })}
        </TableRow>
      ))}
    </TableHeader>
  );
}

export function OverflowFade({ children, title }: { children: ReactNode; title: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const updateOverflow = () => setHasOverflow(element.scrollWidth > element.clientWidth + 1);
    updateOverflow();

    const observer = new ResizeObserver(updateOverflow);
    observer.observe(element);
    return () => observer.disconnect();
  }, [title]);

  return (
    <div
      ref={ref}
      className="admin-table-overflow-fade"
      data-overflow={hasOverflow ? "true" : undefined}
      title={hasOverflow ? title : undefined}
    >
      {children}
    </div>
  );
}
