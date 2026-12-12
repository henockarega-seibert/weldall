import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ groupProviderCount: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/group-assignments",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@weldall/db", () => ({
  db: { groupProvider: { count: mocks.groupProviderCount } },
}));
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/app/_components/herocrumbs")>()),
  // The real one writes the title through an effect, so a static render never sees it.
  HerocrumbsTitle: ({ title }: { title: string }) => <span data-list-title={title} />,
}));
// The list is a client component with its own query client; this file checks the empty state it
// hands over to, so the list stands in as a marker.
vi.mock("../src/app/admin/group-assignments/group-assignments-page", () => ({
  GroupAssignmentsPage: () => <p>Group assignments table</p>,
}));

import {
  ClientPoliciesEmptyState,
  GROUP_PATH_DEFINITION,
  GroupAssignmentsEmptyState,
} from "../src/app/admin/empty-state";
import GroupAssignmentsRoute from "../src/app/admin/group-assignments/page";
import { tableResultCountText } from "../src/app/admin/table-count";

/** The status slot every populated admin list prints its total in. */
const statusSlot = '<div aria-live="polite" class="min-h-[1.25rem]" role="status">';

function textOf(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

/** Every control an empty state offers, so "one action" is counted rather than assumed. */
function controls(html: string): number {
  return html.match(/<a\b|<button\b/g)?.length ?? 0;
}

async function renderEmptyRoute(): Promise<string> {
  mocks.groupProviderCount.mockResolvedValue(0);
  return renderToStaticMarkup(await GroupAssignmentsRoute());
}

beforeEach(() => {
  mocks.groupProviderCount.mockReset().mockResolvedValue(2);
});

describe("the group assignments empty state", () => {
  it("prints the total in the status slot the populated table uses", async () => {
    const html = await renderEmptyRoute();

    expect(html).toContain(statusSlot);
    expect(textOf(html)).toContain(
      tableResultCountText(0, false, { one: "group assignment", many: "group assignments" }),
    );
  });

  it("states one heading, one sentence and one action", () => {
    const html = renderToStaticMarkup(<GroupAssignmentsEmptyState count={0} />);
    const { sentence } = {
      sentence:
        "An assignment maps one directory group to scopes, so the provider that reads those groups has to exist first.",
    };

    expect(html).toMatch(/<h2[^>]*>Group assignments need a group provider\.<\/h2>/);
    expect(textOf(html)).toContain(sentence);
    expect(sentence.match(/[.!?]/g)).toHaveLength(1);
    expect(controls(html)).toBe(1);
    expect(html).toContain('href="/admin/group-providers"');
  });

  it("replaces the disabled create button the route used to stop at", async () => {
    const html = await renderEmptyRoute();

    // The old shape was a heading, a disabled button and no count: neither the button nor the
    // absence of a count survives. The only two controls are the one next step and the email exit
    // the definition names.
    expect(html).not.toMatch(/disabled/i);
    expect(html.match(/href="\/admin\/group-providers"/g)).toHaveLength(1);
    expect(html.match(/href="\/admin\/assignments"/g)).toHaveLength(1);
    expect(html).not.toContain("Group assignments table");
  });
});

describe("the client policy empty state", () => {
  it("sends the reader to the page that can create the group it asks for", () => {
    const html = renderToStaticMarkup(<ClientPoliciesEmptyState count={0} />);

    expect(html).toContain(statusSlot);
    expect(textOf(html)).toContain(
      tableResultCountText(0, false, { one: "group", many: "groups" }),
    );
    expect(html).toMatch(/<h2[^>]*>No group is waiting for a policy\.<\/h2>/);
    expect(controls(html)).toBe(1);
    // A group needs a provider before it can exist, so the action opens the provider page.
    expect(html).toContain('href="/admin/group-providers"');
    expect(html).not.toContain('href="/admin/client-policies/');
  });

  it("says a provider comes first, which is the step the old copy skipped", () => {
    const text = textOf(renderToStaticMarkup(<ClientPoliciesEmptyState count={0} />));

    expect(text).toContain("A group provider reads the directory and syncs its groups");
    expect(text).not.toContain("Add or sync a group in Group providers.");
  });
});

describe("the group path", () => {
  it("is defined once and printed once on /admin/group-assignments", async () => {
    const html = textOf(await renderEmptyRoute());
    const definition = textOf(renderToStaticMarkup(<p>{GROUP_PATH_DEFINITION}</p>));

    expect(html.split(definition).length - 1).toBe(1);
  });

  it("is named the same way on /admin, which names it without defining it again", () => {
    const overview = readFileSync(new URL("../src/app/admin/page.tsx", import.meta.url), "utf8");
    const definition = textOf(renderToStaticMarkup(<p>{GROUP_PATH_DEFINITION}</p>));

    // Both pages print this sentence, so a reader meets the same words in both places.
    expect(definition).toContain("The group path is optional.");
    expect(overview).toContain("The group path is optional.");
    // /admin names the term; only the group-assignments page defines what it is.
    expect(definition).toContain("It grants scopes by directory group");
    expect(overview).not.toContain("It grants scopes by directory group");
  });

  it("keeps the email exit beside the definition instead of in a second sentence", async () => {
    const html = await renderEmptyRoute();

    expect(html).toContain('href="/admin/assignments"');
    expect(textOf(html)).toContain("Grant scopes by email instead");
  });
});
