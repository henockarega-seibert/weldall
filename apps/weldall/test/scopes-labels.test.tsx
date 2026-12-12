import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The list query's answer: the rows this page holds, and the total for the whole set. */
const mocks = vi.hoisted(() => ({
  scopes: { items: [] as unknown[], total: 0 },
  query: { q: "", page: 1, sort: [] as { id: string; desc: boolean }[] },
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
// The title writes through an effect, so a static render never sees the prop the page passed.
// Rendering it as the heading it becomes is what lets the definition be ordered against the h1.
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/app/_components/herocrumbs")>();
  return {
    ...actual,
    HerocrumbsActions: ({ children }: { children: ReactNode }) => <>{children}</>,
    HerocrumbsTitle: ({ title }: { title: string }) => <h1 data-page-title={title}>{title}</h1>,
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

import ScopesPage from "../src/app/admin/scopes/page";

/** The one wording the admin area uses for what a scope is, so this page does not coin a second. */
const DEFINITION =
  "A scope is a named permission, such as weldall:administer, that a person or a machine client must hold before Weldall allows the action it names.";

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

/** The page's own sentences, which stop where the table's live count begins. */
const prose = (html: string) => readableText(html.slice(0, html.indexOf('role="status"')));

/** What the live region announces, so a count is read from the status and not from the rows. */
function statusSlot(html: string): string {
  const slot = /<div aria-live="polite"[^>]*role="status"[^>]*>([\s\S]*?)<\/div>/u.exec(html);
  if (slot?.[1] === undefined) throw new Error("the page renders no status slot");
  return readableText(slot[1]);
}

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

const render = async () => renderToStaticMarkup(await ScopesPage());

beforeEach(() => {
  mocks.scopes = { items: [], total: 0 };
  mocks.query = { q: "", page: 1, sort: [] };
});

describe("the scope definition", () => {
  it("is the first thing under the heading, before any column talk", async () => {
    const html = await render();
    const headingEnd = html.indexOf("</h1>") + "</h1>".length;
    const afterHeading = html.slice(headingEnd);
    const firstParagraph = afterHeading.slice(
      afterHeading.indexOf("<p"),
      afterHeading.indexOf("</p>"),
    );

    expect(html.indexOf("<h1")).toBeGreaterThan(-1);
    // Nothing is printed between the heading and the definition: no count, no column legend.
    expect(afterHeading.trimStart().startsWith("<p")).toBe(true);
    expect(readableText(firstParagraph)).toContain(DEFINITION);
  });

  it("links the list that answers whether a person holds a scope", async () => {
    const html = await render();

    expect(html).toContain('href="/scopes"');
    expect(readableText(html)).toContain("scopes directory");
  });
});

describe("the count the page prints", () => {
  it("is one sentence, and it is the table's status line", async () => {
    mocks.scopes = { items: [scope("expenses:read", 3), scope("crm:read", 0)], total: 2 };

    const html = await render();

    // The status line is the only place the page counts anything.
    expect(statusSlot(html)).toBe("2 scopes in total.");
    expect(readableText(html).match(/\d[\d,]* scopes?\b/gu) ?? []).toHaveLength(1);
    // The page's own prose adds no second count to read against it.
    expect(prose(html)).not.toMatch(/\d/);
    expect(prose(html)).not.toMatch(/in total/iu);
  });

  it("counts the rows the table shows when it shows them all", async () => {
    mocks.scopes = { items: [scope("expenses:read", 3), scope("crm:read", 0)], total: 2 };

    const html = await render();

    expect(html.match(/<tr\b/gu) ?? []).toHaveLength(3);
    expect(statusSlot(html)).toBe("2 scopes in total.");
  });
});

describe("the holder count", () => {
  it("stands alone, with no denominator to read against a total", async () => {
    mocks.scopes = { items: [scope("expenses:read", 1)], total: 1 };

    const html = await render();
    const text = readableText(html);

    // The sentence names its own holders: no "1 of 3", no reference to a count printed elsewhere.
    expect(text).toContain("how many holders each one has");
    expect(prose(html)).not.toMatch(/\d+\s+of\s+\d+/u);
    expect(prose(html)).not.toMatch(/the count above|that total|of the total/iu);
  });
});
