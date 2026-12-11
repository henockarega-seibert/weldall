import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
        create: { mutationOptions: () => ({}) },
        update: { mutationOptions: () => ({}) },
        delete: { mutationOptions: () => ({}) },
      },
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
import {
  columnResizeBounds,
  ResizableTable,
  ResizableTableHeader,
} from "../src/app/admin/resizable-table";
import { deleteScopeDescription, ScopesTable } from "../src/app/admin/scopes/scopes-table";
import { auditEventCopy } from "../src/lib/audit-event-labels";

const noQueryState = {
  from: "",
  to: "",
  eventType: "",
  outcome: "",
  actorEmail: "",
  subject: "",
  page: 1,
  sort: [{ id: "occurredAt", desc: true }],
};
const noScopeFilters = { page: 1, q: "", sort: [{ id: "key", desc: false }] };

const appScope = {
  assignmentCount: 3,
  createdAt: "2026-12-08T20:00:00.000Z",
  description: "Read expenses.",
  id: "scope-app",
  isSystem: false,
  key: "expenses:read",
  management: { type: "manual" },
  updatedAt: "2026-12-08T20:59:00.000Z",
  version: 7,
};
const systemScope = {
  ...appScope,
  assignmentCount: 0,
  description: "Administer Weldall scopes and assignments.",
  id: "scope-system",
  isSystem: true,
  key: "weldall:administer",
  version: 1,
};

function auditEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: "audit-1",
    schemaVersion: 1,
    eventType: "skill.created",
    occurredAt: "2026-12-12T09:14:00.000Z",
    actorType: "user",
    actorId: "user-1",
    actorEmail: "alice@example.com",
    clientId: null,
    requestId: "request-1",
    correlationId: null,
    outcome: "success",
    reasonCode: null,
    subjectType: "skill",
    subjectId: "cmxg2rcdd0005n401i10csvyk",
    metadata: { slug: "expense-helper" },
    subjectLabel: "expense-helper",
    ...overrides,
  };
}

function renderScopes() {
  mocks.useQueryStates.mockReturnValue([noScopeFilters, vi.fn()]);
  mocks.useQuery.mockReturnValue({
    data: { items: [appScope, systemScope], total: 2 },
    error: null,
    isPending: false,
  });
  return renderToStaticMarkup(<ScopesTable />);
}

function renderAudit(items: Array<Record<string, unknown>> = [auditEvent()]) {
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
  mocks.useQuery.mockReturnValue({
    data: { items, total: items.length },
    error: null,
    isPending: false,
  });
  return renderToStaticMarkup(<AuditEventsTable />);
}

function attributeReader(attributes: string) {
  return (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1];
}

/** The `th[scope=row]` cell of every data row, in row order. */
function rowHeaders(html: string) {
  return [...html.matchAll(/<th\b([^>]*\bscope="row"[^>]*)>([\s\S]*?)<\/th>/g)].map((match) => ({
    attribute: attributeReader(match[1] ?? ""),
    content: match[2] ?? "",
  }));
}

/**
 * What a screen reader announces for a cell: its aria-label, else the text of the element its
 * aria-labelledby points at. A cell whose name comes from its content is not read here.
 */
function cellName(html: string, attribute: (name: string) => string | undefined) {
  const label = attribute("aria-label");
  if (label !== undefined) return label;
  const id = attribute("aria-labelledby");
  if (id === undefined) return undefined;
  const target = new RegExp(`<span[^>]*\\bid="${id}"[^>]*>([^<]*)</span>`).exec(html);
  return target?.[1];
}

/** The opening tag of the row that carries the given attribute text. */
function rowTag(html: string, marker: string) {
  const tag = new RegExp(`<tr\\b[^>]*${marker}[^>]*>`).exec(html)?.[0] ?? "";
  return attributeReader(tag);
}

/** Every resize separator in the header, read by attribute. */
function separators(html: string) {
  return [...html.matchAll(/<div\b([^>]*\brole="separator"[^>]*)>/g)].map((match) =>
    attributeReader(match[1] ?? ""),
  );
}

function separator(html: string, label: string) {
  const found = separators(html).find((read) => read("aria-label") === `Resize ${label} column`);
  if (!found) throw new Error(`no resize separator for ${label}`);
  return found;
}

type Person = { email: string; name: string };

const columns: ColumnDef<Person>[] = [
  { accessorKey: "name", header: "Name", size: 200, minSize: 100, maxSize: 300 },
  // No maxSize: the column is bounded by the table, not by the library's sentinel.
  { accessorKey: "email", header: "Email", size: 240, minSize: 120 },
];

function Header() {
  const table = useReactTable({
    data: [{ name: "Ada", email: "ada@example.test" }],
    columns,
    getCoreRowModel: getCoreRowModel(),
    enableColumnResizing: true,
  });
  return (
    <ResizableTable name="People">
      <ResizableTableHeader table={table} />
    </ResizableTable>
  );
}

beforeEach(() => {
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
});

describe("scope row header", () => {
  it("names the row and its row header after the scope, and keeps the verb on the control", () => {
    const html = renderScopes();
    const [app, system] = rowHeaders(html);

    expect(cellName(html, app.attribute)).toBe("expenses:read");
    expect(app.content).toContain('aria-label="Edit expenses:read"');
    // The row's own name is the scope, so the verb is announced once, by the control.
    expect(rowTag(html, 'aria-label="expenses:read"')("aria-label")).toBe("expenses:read");
    // A system scope has no edit control, and the row is still named after the scope.
    expect(cellName(html, system.attribute)).toBe("weldall:administer");
    expect(rowTag(html, 'aria-label="weldall:administer"')("aria-label")).toBe(
      "weldall:administer",
    );
  });

  it("prints the scope and what the delete takes away", () => {
    expect(deleteScopeDescription({ assignmentCount: 3, key: "expenses:read" })).toBe(
      "Delete expenses:read? This atomically removes it from 3 assignments. This cannot be undone.",
    );
    expect(deleteScopeDescription({ assignmentCount: 0, key: "expenses:write" })).toContain(
      "No assignment holds it.",
    );
  });
});

describe("audit row header", () => {
  it("names the row header after the object, not after the details control", () => {
    const html = renderAudit();
    const [header] = rowHeaders(html);
    const name = cellName(html, header.attribute);

    expect(name).toBe("expense-helper");
    expect(name).not.toContain("Show details");
    // The verb stays on the control that performs it; the row header names the object.
    expect(header.content).toContain('aria-label="Show details for this event"');
    expect(header.content).not.toContain("expense-helper");
  });

  it("carries the object in the row's name, after its fields", () => {
    const html = renderAudit();
    const name = rowTag(html, 'aria-rowindex="2"')("aria-label") ?? "";

    expect(name).toContain("Subject: expense-helper");
    expect(name).toContain("Type: Skill added (skill.created)");
  });

  it("falls back to the event's kind when the event names no object", () => {
    const html = renderAudit([
      auditEvent({ eventType: "login.provider.saved", subjectId: null, subjectLabel: null }),
    ]);
    const [header] = rowHeaders(html);

    expect(cellName(html, header.attribute)).toBe(auditEventCopy("login.provider.saved").label);
  });
});

describe("column resize separators", () => {
  it("keeps the resize separators out of the tab order by default", () => {
    const html = renderToStaticMarkup(<Header />);

    expect(separators(html)).toHaveLength(2);
    expect(separators(html).map((read) => read("tabindex"))).toEqual(["-1", "-1"]);
  });

  it("offers the keyboard resize handles from the table's own menu", () => {
    const html = renderToStaticMarkup(<Header />);
    const trigger = [...html.matchAll(/<button\b([^>]*)>/g)]
      .map((match) => attributeReader(match[1] ?? ""))
      .find((read) => read("aria-label") === "People options");

    expect(trigger).toBeDefined();
    expect(trigger?.("aria-haspopup")).toBe("menu");
    expect(html).toContain("Resize columns with the keyboard, off");
  });

  it("announces the range a column can really reach", () => {
    const html = renderToStaticMarkup(<Header />);

    // The table is 200 + 240 wide, so the column without a maxSize ends at 440.
    expect(separator(html, "Email")("aria-valuemax")).toBe("440");
    expect(separator(html, "Email")("aria-valuemin")).toBe("120");
    expect(separator(html, "Email")("aria-valuenow")).toBe("240");
    expect(separator(html, "Name")("aria-valuemax")).toBe("300");
  });

  it("clamps a declared maxSize below the column's minimum", () => {
    expect(columnResizeBounds({ maxSize: 300, minSize: 100 }, 440)).toEqual({
      maxSize: 300,
      minSize: 100,
    });
    expect(columnResizeBounds({}, 440)).toEqual({ maxSize: 440, minSize: 20 });
    expect(columnResizeBounds({ maxSize: 10, minSize: 100 }, 440)).toEqual({
      maxSize: 100,
      minSize: 100,
    });
  });
});
