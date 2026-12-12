import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** One instant, seeded into every table below so their renderings can be compared. */
const INSTANT = "2026-03-04T13:05:09.000Z";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  /** The URL state every table reads. Each table takes the keys it uses and ignores the rest. */
  tableQuery: { q: "", source: "", page: 1, sort: [] as { id: string; desc: boolean }[] },
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.query,
  useMutation: () => ({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() }),
  useQueryClient: () => ({ getQueryData: vi.fn(), invalidateQueries: vi.fn() }),
}));
vi.mock("@/trpc/react", () => {
  const queryOptions = () => ({});
  const mutationOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        agents: { list: { queryOptions } },
        apps: { list: { queryOptions } },
        groupAssignments: { list: { queryOptions } },
        groupProviders: { list: { queryOptions }, delete: { mutationOptions } },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: () => [mocks.tableQuery, vi.fn()],
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));

import { formatDateTime } from "../src/lib/format-date";
import { AgentsTable } from "../src/app/admin/agents/agents-table";
import { AppsTable } from "../src/app/admin/apps/apps-table";
import { GroupAssignmentsPage } from "../src/app/admin/group-assignments/group-assignments-page";
import { GroupProvidersPage } from "../src/app/admin/group-providers/providers-page";

const agent = {
  id: "agent-1",
  name: "Invoice triage",
  description: "Sorts incoming invoices.",
  ownerId: "user-1",
  ownerName: "Sam Rivera",
  ownerEmail: "sam@example.com",
  scopes: [],
  revision: 1,
  createdAt: INSTANT,
  updatedAt: INSTANT,
  expiresAt: INSTANT,
  expired: false,
  resource: { id: "resource-1", key: "expenses", name: "Expenses" },
  catalogState: "fresh",
};

const app = {
  id: "app-1",
  name: "Expense desk",
  description: "Files expenses.",
  ownerId: "user-1",
  ownerName: "Sam Rivera",
  ownerEmail: "sam@example.com",
  scopes: [],
  revision: 1,
  createdAt: INSTANT,
  updatedAt: INSTANT,
  expiresAt: INSTANT,
  expired: false,
  resource: { id: "resource-1", key: "expenses", name: "Expenses" },
  repository: null,
  url: null,
  catalogState: "fresh",
};

const groupAssignment = {
  id: "assignment-1",
  providerId: "provider-1",
  providerKey: "company-directory",
  providerName: "Company directory",
  groupId: "finance",
  scopes: ["expenses:read"],
  version: 1,
  createdAt: INSTANT,
  updatedAt: INSTANT,
  management: { type: "manual" },
};

const groupProvider = {
  id: "provider-1",
  key: "company-directory",
  name: "Company directory",
  adapterType: "management-api-v1",
  baseUrl: "https://directory.example.com",
  tenantId: null,
  clientId: null,
  enabled: true,
  version: 1,
  hasToken: true,
  readiness: "READY",
  management: { type: "manual" },
  assignmentCount: 0,
  createdAt: INSTANT,
  updatedAt: INSTANT,
};

/** Every clock time the markup prints, with the zone label when one follows it. */
const printedTimes = (html: string) =>
  [...html.matchAll(/\d{1,2}:\d{2}:\d{2} [AP]M(?: [A-Za-z]{2,5})?/g)].map((match) => match[0]);

const appSource = (path: string) =>
  readFileSync(new URL(`../src/app/admin/${path}`, import.meta.url), "utf8");

/** Each table names its own timestamp column, so the cell is read from the table, not the page. */
const timeCells = (html: string) =>
  [...html.matchAll(/<time[^>]*>([^<]*)<\/time>/gi)].map((match) => match[0]);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tableQuery = { q: "", source: "", page: 1, sort: [] };
});

describe("S45B the remaining admin tables print the one timestamp", () => {
  it("renders the agents table's three date columns in the canonical UTC format", () => {
    mocks.query.mockReturnValue({
      data: { items: [agent], total: 1 },
      isPending: false,
      error: null,
    });

    const html = renderToStaticMarkup(<AgentsTable />);
    const cells = timeCells(html);

    // Created, Last changed and Expires all carry the same instant, printed the same way.
    expect(cells).toHaveLength(3);
    for (const cell of cells) {
      expect(cell).toContain(`dateTime="${INSTANT}"`);
      expect(cell).toContain(`>${formatDateTime(INSTANT)}<`);
    }
    for (const text of printedTimes(html)) expect(text.endsWith(" UTC")).toBe(true);
  });

  it("renders the apps table's three date columns in the canonical UTC format", () => {
    mocks.query.mockReturnValue({
      data: { items: [app], total: 1 },
      isPending: false,
      error: null,
    });

    const html = renderToStaticMarkup(<AppsTable />);
    const cells = timeCells(html);

    expect(cells).toHaveLength(3);
    for (const cell of cells) {
      expect(cell).toContain(`dateTime="${INSTANT}"`);
      expect(cell).toContain(`>${formatDateTime(INSTANT)}<`);
    }
    for (const text of printedTimes(html)) expect(text.endsWith(" UTC")).toBe(true);
  });

  it("renders a group assignment's updated time in the canonical UTC format", () => {
    mocks.query.mockReturnValue({
      data: { items: [groupAssignment], total: 1 },
      isPending: false,
      error: null,
    });

    const html = renderToStaticMarkup(<GroupAssignmentsPage />);

    expect(html).toContain(`dateTime="${INSTANT}"`);
    expect(html).toContain(`>${formatDateTime(INSTANT)}<`);
    for (const text of printedTimes(html)) expect(text.endsWith(" UTC")).toBe(true);
  });

  it("renders a group provider's updated time in the canonical UTC format", () => {
    mocks.query.mockReturnValue({ data: [groupProvider], isPending: false, error: null });

    const html = renderToStaticMarkup(<GroupProvidersPage />);

    expect(html).toContain(`dateTime="${INSTANT}"`);
    expect(html).toContain(`>${formatDateTime(INSTANT)}<`);
    for (const text of printedTimes(html)) expect(text.endsWith(" UTC")).toBe(true);
  });

  it("keeps no second date formatter in any of the four tables", () => {
    for (const path of [
      "agents/agents-table.tsx",
      "apps/apps-table.tsx",
      "group-assignments/group-assignments-page.tsx",
      "group-providers/providers-page.tsx",
    ]) {
      const source = appSource(path);

      expect(source, path).not.toContain("Intl.DateTimeFormat");
      expect(source, path).toContain('from "@/lib/format-date"');
    }
  });
});
