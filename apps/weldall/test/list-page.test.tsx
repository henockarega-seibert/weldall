import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pathname: { current: "/admin" },
  groupProviderCount: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname.current,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@weldall/db", () => ({
  db: { groupProvider: { count: mocks.groupProviderCount } },
}));
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/app/_components/herocrumbs")>();
  return {
    ...actual,
    // The real one writes the title through an effect, so a static render never sees the
    // prop the page passed. Render it as a marker to prove the page and the tab agree.
    HerocrumbsTitle: ({ title }: { title: string }) => <span data-list-title={title} />,
  };
});
// The three lists are client components with their own queries; this file checks the header
// they share, so each list stands in as a marker.
vi.mock("../src/app/admin/assignments/assignments-table", () => ({
  AssignmentsTable: () => <p>Scope assignments table</p>,
}));
vi.mock("../src/app/admin/client-policies/client-policies-page", () => ({
  ClientPoliciesPage: () => <p>Client policies list</p>,
}));
vi.mock("../src/app/admin/group-assignments/group-assignments-page", () => ({
  GroupAssignmentsPage: () => <p>Group assignments table</p>,
}));

import { AdminPageChrome, adminRouteTitle } from "../src/app/_components/herocrumbs";
import AssignmentsPage, * as assignments from "../src/app/admin/assignments/page";
import ClientPoliciesPage, * as clientPolicies from "../src/app/admin/client-policies/page";
import GroupAssignmentsPage, * as groupAssignments from "../src/app/admin/group-assignments/page";
import { ListPage } from "../src/app/admin/list-page";

const count = (html: string, needle: string) => html.split(needle).length - 1;

async function renderChrome(pathname: string, page: ReactNode) {
  mocks.pathname.current = pathname;
  return renderToStaticMarkup(<AdminPageChrome>{page}</AdminPageChrome>);
}

beforeEach(() => {
  mocks.groupProviderCount.mockReset().mockResolvedValue(2);
});

describe("ListPage", () => {
  it("prints one sentence between the page name and the list", () => {
    const html = renderToStaticMarkup(
      <ListPage title="Scopes" description="What a scope is.">
        <p>the list</p>
      </ListPage>,
    );

    expect(html.indexOf("What a scope is.")).toBeLessThan(html.indexOf("the list"));
  });

  it("adds no count, pager or table region of its own", () => {
    const html = renderToStaticMarkup(
      <ListPage title="Scopes" description="What a scope is.">
        <p>the list</p>
      </ListPage>,
    );

    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('role="region"');
    expect(html).not.toMatch(/pagination|next page|previous page/i);
  });

  it("takes a page that carries its own explanation without a second sentence", () => {
    const html = renderToStaticMarkup(
      <ListPage title="Client policies">
        <p>the list</p>
      </ListPage>,
    );

    // Nothing of its own between the title and the list: the page already has an intro.
    expect(count(html, "<p")).toBe(1);
    expect(html.endsWith("<p>the list</p>")).toBe(true);
  });
});

const assignmentsIntro = "An assignment grants scopes to one email address";
const groupIntro = "An assignment maps one directory group to scopes";

describe("admin list pages", () => {
  it("gives every list the same header before its content", async () => {
    const pages = [
      [
        "/admin/assignments",
        <AssignmentsPage key="assignments" />,
        "Scope assignments table",
        assignmentsIntro,
      ],
      [
        "/admin/client-policies",
        <ClientPoliciesPage key="policies" />,
        "Client policies list",
        null,
      ],
      [
        "/admin/group-assignments",
        await GroupAssignmentsPage(),
        "Group assignments table",
        groupIntro,
      ],
    ] as const;

    for (const [pathname, page, marker, intro] of pages) {
      const html = await renderChrome(pathname, page);
      const title = adminRouteTitle(pathname);

      expect(title).not.toBeNull();
      expect(count(html, `${title}</h1>`)).toBe(1);
      expect(html.indexOf(`${title}</h1>`)).toBeLessThan(html.indexOf(marker));
      if (intro) {
        expect(count(html, intro)).toBe(1);
        expect(html.indexOf(`${title}</h1>`)).toBeLessThan(html.indexOf(intro));
        expect(html.indexOf(intro)).toBeLessThan(html.indexOf(marker));
      }
    }
  });

  it("keeps one title per page, matching the tab", async () => {
    const pages = [
      ["/admin/assignments", <AssignmentsPage key="assignments" />, assignments.metadata],
      ["/admin/client-policies", <ClientPoliciesPage key="policies" />, clientPolicies.metadata],
      ["/admin/group-assignments", await GroupAssignmentsPage(), groupAssignments.metadata],
    ] as const;

    for (const [pathname, page, metadata] of pages) {
      const title = adminRouteTitle(pathname);
      expect(metadata.title).toBe(title);
      expect(count(renderToStaticMarkup(page), `data-list-title="${title}"`)).toBe(1);
    }
  });

  it("explains what a scope assignment is, next to the list", () => {
    const html = renderToStaticMarkup(<AssignmentsPage />);

    expect(count(html, assignmentsIntro)).toBe(1);
    expect(html).toContain("so a person holds exactly the access those scopes give");
    expect(html.indexOf(assignmentsIntro)).toBeLessThan(html.indexOf("Scope assignments table"));
    expect(html).toContain('href="/admin/scopes"');
    expect(html).toContain('href="/admin/group-assignments"');
  });

  it("leaves the count and the pager to the list on every page", async () => {
    for (const html of [
      renderToStaticMarkup(<AssignmentsPage />),
      renderToStaticMarkup(<ClientPoliciesPage />),
      renderToStaticMarkup(await GroupAssignmentsPage()),
    ]) {
      expect(html).not.toContain('role="status"');
      expect(html).not.toMatch(/pagination|next page|previous page/i);
    }
  });

  it("describes a group assignment only once a provider exists", async () => {
    const withProvider = renderToStaticMarkup(await GroupAssignmentsPage());

    expect(count(withProvider, groupIntro)).toBe(1);
    expect(withProvider).toContain("so every member of the group holds exactly those scopes");

    mocks.groupProviderCount.mockResolvedValue(0);
    const withoutProvider = renderToStaticMarkup(await GroupAssignmentsPage());

    expect(withoutProvider).not.toContain(
      "so every member of the group holds exactly those scopes",
    );
    expect(count(withoutProvider, "a group provider has to exist first")).toBe(1);
  });
});
