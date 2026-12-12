import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The list query's answer: the rows this page holds, and the total for the whole set. */
const mocks = vi.hoisted(() => ({
  scopes: { items: [] as unknown[], total: 0 },
  query: { q: "", page: 1, sort: [] as { id: string; desc: boolean }[] },
  // The machine-client read the page makes beside the list query. Each case states its own answer,
  // so the holders a seeded database happens to carry cannot move the count this page prints.
  machines: [] as unknown[],
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: mocks.scopes, error: null, isPending: false }),
  useMutation: () => ({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() }),
  useQueryClient: () => ({ getQueryData: vi.fn(), invalidateQueries: vi.fn() }),
}));
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string[]) => ({ queryKey: key, queryFn: () => Promise.resolve(null) });
  const mutationOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        scopes: {
          list: { queryOptions: () => queryOptions(["scopes"]) },
          create: { mutationOptions },
          update: { mutationOptions },
          delete: { mutationOptions },
        },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/scopes",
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
vi.mock("../src/server/machines/service", () => ({
  listMachineClients: async () => mocks.machines,
}));

import ScopesPage from "../src/app/admin/scopes/page";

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

const scope = (key: string, assignmentCount: number) => ({
  assignmentCount,
  createdAt: "2026-03-04T13:05:09.000Z",
  description: "Read expenses",
  id: `scope-${key}`,
  isSystem: false,
  key,
  management: { type: "manual" },
  updatedAt: "2026-03-04T13:05:09.000Z",
  version: 1,
});

const renderText = async () => readableText(renderToStaticMarkup(await ScopesPage()));

/** A machine client the page's machine read returns, holding one scope key. */
const machine = (id: string, name: string, scopeKey: string) => ({
  access: { scopeKeys: [scopeKey] },
  id,
  name,
});

/**
 * The Held by control for one scope: the button that opens its holder list, count and label
 * included. Empty when no such control rendered, so the assertions below fail with a readable diff.
 */
function heldByButton(html: string, scopeKey: string): string {
  const labelEnd = html.indexOf(`holders of ${scopeKey}"`);
  if (labelEnd < 0) return "";
  return html.slice(html.lastIndexOf("<button", labelEnd), html.indexOf("</button>", labelEnd));
}

beforeEach(() => {
  mocks.scopes = { items: [], total: 0 };
  mocks.query = { q: "", page: 1, sort: [] };
  mocks.machines = [];
});

describe("/admin/scopes totals", () => {
  it("prints one total sentence, and it counts the whole set rather than the rows", async () => {
    // Two rows on the page, thirty scopes in the set: the sentence must print the set's total.
    mocks.scopes = { items: [scope("expenses:read", 3), scope("crm:read", 0)], total: 30 };

    const text = await renderText();

    expect(text.match(/\d[\d,]* scopes? in total/g)).toHaveLength(1);
    expect(text).toContain("30 scopes in total.");
    expect(text).not.toContain("2 scopes");
  });

  it("keeps that one sentence when a search narrows the set", async () => {
    mocks.query = { ...mocks.query, q: "expenses" };
    mocks.scopes = { items: [scope("expenses:read", 3)], total: 4 };

    const text = await renderText();

    expect(text.match(/(?:in total|match these filters)/g)).toHaveLength(1);
    expect(text).toContain("4 scopes match these filters.");
  });
});

describe("/admin/scopes Held by column", () => {
  it("counts the machine grants as holders, in the sentence that describes the column", async () => {
    mocks.scopes = { items: [scope("expenses:read", 3)], total: 1 };

    expect(await renderText()).toMatch(
      /The Held by column counts scope assignments, group assignments and machine clients\. A machine client holds scopes too, so its grant counts as one holder\. The number itself opens the list of holders\./,
    );
  });

  it("prints the count the sentence describes, and opens the list the sentence names", async () => {
    // The machine read answers with no machine clients, so this row's three holders are its own.
    mocks.machines = [];
    mocks.scopes = { items: [scope("expenses:read", 3)], total: 1 };

    const cell = heldByButton(renderToStaticMarkup(await ScopesPage()), "expenses:read");

    // The cell is the control that opens the holder list; the list itself carries the links.
    expect(cell).toContain('aria-label="Show the 3 holders of expenses:read"');
    expect(cell).toContain('type="button"');
    expect(cell).toContain(">3</span>");
  });

  it("adds a machine client's grant to that count, so one holder reads one higher", async () => {
    // One machine client holds expenses:read and another holds a scope this row is not, so only the
    // matching grant may move the count: four holders, not five.
    mocks.machines = [
      machine("machine-expenses-reader", "Development expenses reader", "expenses:read"),
      machine("machine-crm-reader", "CRM reader", "crm:read"),
    ];
    mocks.scopes = { items: [scope("expenses:read", 3)], total: 1 };

    const cell = heldByButton(renderToStaticMarkup(await ScopesPage()), "expenses:read");

    expect(cell).toContain('aria-label="Show the 4 holders of expenses:read"');
    expect(cell).toContain(">4</span>");
  });
});
