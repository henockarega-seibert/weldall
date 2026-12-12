import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ list: vi.fn(), tableQuery: { q: "", page: 1 } }));

vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.list,
  useMutation: () => ({ error: null, isPending: false, mutate: vi.fn(), reset: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/trpc/react", () => {
  const queryOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        groupAssignments: { list: { queryOptions } },
        assignments: { list: { queryOptions } },
        scopes: { list: { queryOptions } },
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
// The real title writes through an effect, so a static render never sees the prop the page
// passed; render it as the heading it becomes so the page name and the document title can be
// compared to one string. `adminRouteTitle` stays real, so the nav label is compared too.
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/app/_components/herocrumbs")>()),
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  HerocrumbsTitle: ({ title }: { title: string }) => <h1 data-page-title={title}>{title}</h1>,
}));
// Both tables are client components with their own queries; each stands in as a marker so the
// assertions read the prose around them.
vi.mock("../src/app/admin/assignments/assignments-table", () => ({
  AssignmentsTable: () => <p>Email assignments table</p>,
}));
vi.mock("../src/app/admin/scopes/scopes-table", () => ({
  ScopesTable: () => <p>Scope table</p>,
}));

import { adminRouteTitle } from "../src/app/_components/herocrumbs";
import AssignmentsPage, {
  metadata as assignmentsMetadata,
} from "../src/app/admin/assignments/page";
import { GroupAssignmentsPage } from "../src/app/admin/group-assignments/group-assignments-page";
import ScopesPage, { metadata as scopesMetadata } from "../src/app/admin/scopes/page";
import { AUDIT_EVENT_COPY } from "../src/lib/audit-event-labels";

/**
 * The alias Q49 retires: one noun for the email grant, so the group grant can keep its own. The
 * plural contains the singular, which is why one entry covers both spellings.
 */
const RETIRED_NOUN = "membership assignment";

/** The shared status slot every populated admin table renders its count in. */
const STATUS_SLOT =
  /<div aria-live="polite" class="min-h-\[1\.25rem\]" role="status">([\s\S]*?)<\/div>/u;

const noGroupAssignments = { data: { items: [], total: 0 }, isPending: false, error: null };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tableQuery = { q: "", page: 1 };
  mocks.list.mockReturnValue(noGroupAssignments);
});

/** The group assignment list as the server answers it: a deployment total, no rows on this page. */
function withGroupAssignmentTotal(total: number) {
  mocks.list.mockReturnValue({ data: { items: [], total }, isPending: false, error: null });
}

const renderAssignmentsPage = () => renderToStaticMarkup(<AssignmentsPage />);
const renderScopesPage = async () => renderToStaticMarkup(await ScopesPage());
const renderGroupAssignmentsPage = () => renderToStaticMarkup(<GroupAssignmentsPage />);

function retiredNounsIn(html: string): string[] {
  return readableText(html).toLowerCase().includes(RETIRED_NOUN) ? [RETIRED_NOUN] : [];
}

/** What the shared status slot announces, so a count is read from the slot and not the prose. */
function statusSlot(html: string): string {
  const slot = STATUS_SLOT.exec(html);
  if (slot?.[1] === undefined) throw new Error("the page renders no status slot");
  return readableText(slot[1]);
}

describe("email assignments and group assignments are named apart", () => {
  it("names the email kind in the assignments page prose", () => {
    const text = readableText(renderAssignmentsPage());

    expect(text).toContain("lists email assignments");
    expect(text).toContain("grants scopes to one email address");
    expect(text).toContain("grants the same scopes to a directory group");
  });

  it("names the group kind in the group assignments page prose", () => {
    const text = readableText(renderGroupAssignmentsPage());

    expect(text).toContain("Group assignments need a group provider.");
    expect(text).toContain("maps one directory group to scopes");
  });

  it("prints the retired noun on none of the three admin pages", async () => {
    for (const html of [
      renderAssignmentsPage(),
      await renderScopesPage(),
      renderGroupAssignmentsPage(),
    ]) {
      expect(retiredNounsIn(html)).toEqual([]);
    }
  });

  it("catches the alias the users page still prints", () => {
    // The scan is only worth running if it fails on the wording this ticket retires.
    expect(retiredNounsIn("<p>Group membership assignments grant scopes as well.</p>")).toEqual([
      RETIRED_NOUN,
    ]);
  });

  it("gives each audit label its own noun", () => {
    expect(AUDIT_EVENT_COPY["user_scopes.created"].label).toBe("Email assignment created");
    expect(AUDIT_EVENT_COPY["group_scopes.created"].label).toBe("Group assignment created");
  });

  it("keeps the retired noun out of every audit label", () => {
    for (const copy of Object.values(AUDIT_EVENT_COPY)) {
      expect(`${copy.label} ${copy.description}`.toLowerCase()).not.toContain("membership");
    }
  });
});

describe("in total counts the deployment, not the page", () => {
  it("states the deployment total when the page holds no rows", () => {
    withGroupAssignmentTotal(7);

    expect(statusSlot(renderGroupAssignmentsPage())).toBe("7 group assignments in total.");
  });

  it("states a zero total in the empty state's status slot", () => {
    expect(statusSlot(renderGroupAssignmentsPage())).toBe("0 group assignments in total.");
  });

  it("keeps the reader's own holdings off the admin scope page", async () => {
    // The public /scopes sentence is the one that says what the reader holds; the admin page
    // lists every scope the deployment defines, so it must not borrow that claim.
    const text = readableText(await renderScopesPage());

    expect(text.toLowerCase()).not.toContain("you hold");
  });
});

describe("the scopes page names which grants its Held by column counts", () => {
  it("says the column adds up scope assignments, group assignments and machine clients", async () => {
    const text = readableText(await renderScopesPage());

    expect(text).toContain("The Held by column counts scope assignments");
    expect(text).toContain("group assignments and machine clients.");
  });

  it("says the machine grants count as holders", async () => {
    expect(readableText(await renderScopesPage())).toContain(
      "A machine client holds scopes too, so its grant counts as one holder.",
    );
  });

  it("names the page Scopes, matching the nav label that opened it", async () => {
    const html = await renderScopesPage();

    expect(adminRouteTitle("/admin/scopes")).toBe("Scopes");
    expect(scopesMetadata.title).toBe("Scopes");
    expect(html).toContain('<h1 data-page-title="Scopes">Scopes</h1>');
    expect(html).not.toContain("Admin scopes");
  });
});

describe("the group assignments empty state", () => {
  it("puts the count before the absence it explains", () => {
    const text = readableText(renderGroupAssignmentsPage());

    expect(statusSlot(renderGroupAssignmentsPage())).toBe("0 group assignments in total.");
    expect(text.indexOf("0 group assignments in total.")).toBeLessThan(
      text.indexOf("Group assignments need a group provider."),
    );
  });

  it("keeps one action, which is the provider the grant needs", () => {
    const html = renderGroupAssignmentsPage();

    expect(html).toContain('href="/admin/group-providers"');
    expect(readableText(html)).toContain(
      "the provider that reads those groups has to exist first.",
    );
  });
});

describe("the assignments page keeps its heading and its tab together", () => {
  it("renders the heading the nav label and the document title name", () => {
    const html = renderAssignmentsPage();

    expect(adminRouteTitle("/admin/assignments")).toBe(assignmentsMetadata.title);
    expect(html).toContain(`<h1 data-page-title="${assignmentsMetadata.title}">`);
  });
});

/** Text as a reader sees it: tags removed, whitespace collapsed. */
function readableText(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
