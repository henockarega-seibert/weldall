"use client";

import { useEffect, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import type { Table as TanStackTable } from "@tanstack/react-table";
import { TableHeader, TableHeaderCell, TableRow } from "@astryxdesign/core/Table";
import { sortGlyph, resizeColumnByKey } from "./table-state";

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
// is the live region that announces what a filter left behind.
export function ResizableTable({ children, name, status, ...props }: ResizableTableProps) {
  return (
    <>
      {status ? (
        <div aria-live="polite" className="min-h-[1.25rem]" role="status">
          {status}
        </div>
      ) : null}
      <div aria-label={name} className="directory-table-viewport" role="region" tabIndex={0}>
        <table aria-label={name} {...props}>
          {children}
        </table>
      </div>
    </>
  );
}

export function ResizableTableHeader<T>({ table }: { table: TanStackTable<T> }) {
  return (
    <TableHeader>
      {table.getHeaderGroups().map((headerGroup) => (
        <TableRow key={headerGroup.id} isHeaderRow>
          {headerGroup.headers.map((header) => {
            const sorted = header.column.getIsSorted();
            const label = String(header.column.columnDef.header ?? "");
            const minSize = header.column.columnDef.minSize ?? 20;
            const maxSize = header.column.columnDef.maxSize ?? Number.MAX_SAFE_INTEGER;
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
                    aria-valuemax={maxSize}
                    aria-valuemin={minSize}
                    aria-valuenow={header.getSize()}
                    className="admin-table-resizer"
                    data-resizing={header.column.getIsResizing() ? "true" : undefined}
                    onDoubleClick={() => header.column.resetSize()}
                    onKeyDown={(event) => {
                      const nextSize = resizeColumnByKey(
                        event.key,
                        header.getSize(),
                        event.shiftKey,
                        { minSize, maxSize },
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
                    tabIndex={0}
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
