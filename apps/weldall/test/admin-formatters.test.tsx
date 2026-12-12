import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** One instant, seeded into every surface below so their renderings can be compared. */
const INSTANT = "2026-03-04T13:05:09.000Z";

const mocks = vi.hoisted(() => ({
  rows: {
    audit: { items: [] as unknown[], total: 0 },
    users: { items: [] as unknown[], total: 0 },
    scopes: { items: [] as unknown[], total: 0 },
  },
  /** The URL state every table reads. Each table takes the keys it uses and ignores the rest. */
  query: {
    from: "",
    to: "",
    eventType: "",
    outcome: "",
    actorEmail: "",
    subject: "",
    q: "",
    page: 1,
    sort: [] as { id: string; desc: boolean }[],
  },
}));

// The rows come from the list queries and the filters from the URL, so those two are the only
// inputs replaced here: every assertion below is on the markup the components write.
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey?: unknown[] }) => {
    const key = JSON.stringify(options.queryKey ?? []);
    const page = (data: unknown) => ({ data, error: null, isPending: false });
    if (key.includes('"audit"')) return page(mocks.rows.audit);
    if (key.includes('"users"')) return page(mocks.rows.users);
    if (key.includes('"scopes"')) return page(mocks.rows.scopes);
    if (key.includes('"assignments"')) return page({ items: [], total: 0 });
    return page(null);
  },
  useMutation: () => ({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() }),
  useQueryClient: () => ({ getQueryData: vi.fn(), invalidateQueries: vi.fn() }),
}));
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string[]) => ({ queryKey: key, queryFn: () => Promise.resolve(null) });
  const mutationOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        auditEvents: { list: { queryOptions: () => queryOptions(["audit"]) } },
        users: { list: { queryOptions: () => queryOptions(["users"]) } },
        assignments: { list: { queryOptions: () => queryOptions(["assignments"]) } },
        scopes: {
          list: { queryOptions: () => queryOptions(["scopes"]) },
          options: { queryOptions: () => queryOptions(["scopes", "options"]) },
          create: { mutationOptions },
          update: { mutationOptions },
          delete: { mutationOptions },
        },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ push: vi.fn() }),
}));
// The page shell owns the action slot and the filters portal into it, so the portal target is what
// this harness cannot provide: render the slot's children in place instead.
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/app/_components/herocrumbs")>();
  return {
    ...actual,
    HerocrumbsActions: ({ children }: { children: ReactNode }) => <>{children}</>,
  };
});
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: () => ({}) }),
  parseAsInteger: { withDefault: () => ({}) },
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: () => [mocks.query, vi.fn()],
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));

import { formatTimestamp, timestampDateTime } from "../src/app/_components/format-timestamp";
import { AuditEventsTable } from "../src/app/admin/audit/audit-events-table";
import ScopesPage from "../src/app/admin/scopes/page";
import { UsersTable } from "../src/app/admin/users/users-table";

const auditEvent = (occurredAt = INSTANT) => ({
  id: "audit-1",
  schemaVersion: 1,
  eventType: "skill.created",
  occurredAt,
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
});

const user = (createdAt = INSTANT) => ({
  createdAt,
  email: "sam@example.com",
  emailVerified: true,
  id: "user-1",
  name: "Sam Sample",
});

const scope = {
  assignmentCount: 0,
  createdAt: INSTANT,
  description: "Read expenses",
  id: "scope-1",
  isSystem: false,
  key: "expenses:read",
  management: { type: "manual" },
  updatedAt: INSTANT,
  version: 1,
};

/** Text as a reader sees it: tags removed, whitespace collapsed. */
const readableText = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    // A tag between a word and its punctuation must not read as a space.
    .replace(/\s+([.,;:])/g, "$1")
    .trim();

/** Every clock time the markup prints, with the zone label when one follows it. */
const printedTimes = (html: string) =>
  [...html.matchAll(/\d{1,2}:\d{2}:\d{2} [AP]M(?: [A-Za-z]{2,5})?/g)].map((match) => match[0]);

const appSource = (path: string) =>
  readFileSync(new URL(`../src/app/${path}`, import.meta.url), "utf8");

beforeEach(() => {
  mocks.rows.audit = { items: [], total: 0 };
  mocks.rows.users = { items: [], total: 0 };
  mocks.rows.scopes = { items: [], total: 0 };
  mocks.query = { ...mocks.query, q: "", page: 1, sort: [] };
});

describe("the one admin timestamp", () => {
  it("prints one shape, with seconds and a named zone", () => {
    expect(formatTimestamp(INSTANT)).toBe("Mar 4, 2026, 1:05:09 PM UTC");
    expect(formatTimestamp(INSTANT)).toMatch(
      /^[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2}:\d{2} [AP]M UTC$/,
    );
  });

  it("renders the string and the Date a page holds the same, and falls back to the raw value", () => {
    expect(formatTimestamp(new Date(INSTANT))).toBe(formatTimestamp(INSTANT));
    expect(formatTimestamp("not a timestamp")).toBe("not a timestamp");
    expect(timestampDateTime(INSTANT)).toBe(INSTANT);
    expect(timestampDateTime("not a timestamp")).toBeUndefined();
  });
});

describe("the audit table's timestamps", () => {
  it("prints the cell and the time element through the shared formatter", () => {
    mocks.rows.audit = { items: [auditEvent()], total: 1 };

    const html = renderToStaticMarkup(<AuditEventsTable />);
    const shown = html.match(/<time[^>]*datetime="([^"]+)"[^>]*>([^<]*)<\/time>/i);

    expect(shown?.[1]).toBe(INSTANT);
    expect(shown?.[2]).toBe(formatTimestamp(INSTANT));
  });

  it("prints no timestamp in the row without the zone, including the row's name", () => {
    mocks.rows.audit = { items: [auditEvent()], total: 1 };

    const html = renderToStaticMarkup(<AuditEventsTable />);
    const times = printedTimes(html);
    const rowName = html.match(/<tr[^>]*aria-label="([^"]*)"/)?.[1] ?? "";

    // The cell and the row's accessible name both carry the same instant.
    expect(times.length).toBeGreaterThanOrEqual(2);
    for (const text of times) expect(text.endsWith(" UTC")).toBe(true);
    expect(rowName).toContain(formatTimestamp(INSTANT));
  });

  it("keeps no second date formatter in the table", () => {
    const source = appSource("admin/audit/audit-events-table.tsx");

    expect(source).not.toContain("Intl.DateTimeFormat");
    expect(source).toContain('from "../../_components/format-timestamp"');
  });
});

describe("the users table's timestamp", () => {
  it("prints the time element through the shared formatter and names its instant", () => {
    mocks.rows.users = { items: [user()], total: 1 };

    const html = renderToStaticMarkup(<UsersTable />);

    expect(html).toContain(`dateTime="${INSTANT}"`);
    expect(html).toContain(`>${formatTimestamp(INSTANT)}<`);
    for (const text of printedTimes(html)) expect(text.endsWith(" UTC")).toBe(true);
  });

  it("keeps no second date formatter in the table", () => {
    const source = appSource("admin/users/users-table.tsx");

    expect(source).not.toContain("Intl.DateTimeFormat");
    expect(source).toContain('from "../../_components/format-timestamp"');
  });
});

describe("the users filter's name", () => {
  it("names the field and the value it holds", () => {
    mocks.query = { ...mocks.query, q: "sam@example.com" };

    const html = renderToStaticMarkup(<UsersTable />);

    expect(html).toContain(">Find users: sam@example.com<");
    expect(html).toContain('aria-label="Clear Find users: sam@example.com"');
  });

  it("names the field alone while it holds nothing", () => {
    const html = renderToStaticMarkup(<UsersTable />);

    expect(html).toContain(">Find users<");
    expect(html).not.toContain("Find users:");
  });
});

describe("/admin/scopes", () => {
  it("prints one total sentence, and the total is the table's", async () => {
    mocks.rows.scopes = { items: [scope], total: 30 };

    const text = readableText(renderToStaticMarkup(await ScopesPage()));

    expect(text.match(/in total/gi)).toHaveLength(1);
    expect(text).toContain("30 scopes in total.");
  });

  it("names both kinds the Held by count holds and links both lists", async () => {
    mocks.rows.scopes = { items: [scope], total: 30 };

    const html = renderToStaticMarkup(await ScopesPage());
    const text = readableText(html);

    expect(text).toContain("The Held by column counts scope assignments");
    expect(text).toContain("group assignments and machine clients.");
    expect(html).toContain('href="/admin/assignments"');
    expect(html).toContain('href="/admin/group-assignments"');
    // The scope page states the column's kinds once; the table prints no second explanation.
    expect(text.match(/A machine client holds scopes too/g)).toHaveLength(1);
  });
});
