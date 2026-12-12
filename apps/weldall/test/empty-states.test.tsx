import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tableResultCountText } from "../src/app/admin/table-count";

const mocks = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.query,
  useMutation: () => ({ mutate: vi.fn(), isPending: false, reset: vi.fn(), error: null }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/trpc/react", () => {
  const queryOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        groupProviders: { list: { queryOptions }, delete: { mutationOptions: () => ({}) } },
      },
    }),
  };
});
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

import {
  AgentsEmptyState,
  AppsEmptyState,
  GroupAssignmentsEmptyState,
  GroupProvidersEmptyState,
} from "../src/app/admin/empty-state";
import {
  GroupProvidersPage,
  groupProviderDeleteDescription,
} from "../src/app/admin/group-providers/providers-page";

const provider = {
  id: "provider-1",
  key: "company-directory",
  name: "Company directory",
  adapterType: "management-api-v1" as const,
  baseUrl: "https://directory.example.com",
  tenantId: null,
  clientId: null,
  enabled: true,
  version: 1,
  hasToken: true,
  readiness: "READY",
  management: { type: "manual" as const },
  assignmentCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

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

const emptyStates = [
  {
    name: "group providers",
    EmptyState: GroupProvidersEmptyState,
    noun: { one: "group provider", many: "group providers" },
    heading: "Group providers come first.",
    sentence:
      "Add the provider that reads groups from the directory, then create a group assignment for each group it should grant.",
    action: "Create a group assignment",
    href: "/admin/group-assignments/new",
  },
  {
    name: "group assignments",
    EmptyState: GroupAssignmentsEmptyState,
    noun: { one: "group assignment", many: "group assignments" },
    heading: "Group assignments need a group provider.",
    sentence:
      "An assignment maps one directory group to scopes, so the provider that reads those groups has to exist first.",
    action: "Add a group provider",
    href: "/admin/group-providers",
  },
  {
    name: "apps",
    EmptyState: AppsEmptyState,
    noun: { one: "app", many: "apps" },
    heading: "No apps yet.",
    sentence: "A resource publishes its apps once “Discover apps from this resource” is on.",
    action: "Open resources",
    href: "/admin/resources",
  },
  {
    name: "shared agents",
    EmptyState: AgentsEmptyState,
    noun: { one: "shared agent", many: "shared agents" },
    heading: "No shared agents yet.",
    sentence:
      "A resource publishes the agents it shares once “Discover agents from this resource” is on.",
    action: "Open resources",
    href: "/admin/resources",
  },
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("the shared empty state", () => {
  for (const state of emptyStates) {
    it(`prints the total, one heading, one sentence and one action for ${state.name}`, () => {
      const html = renderToStaticMarkup(<state.EmptyState count={0} />);

      expect(html).toContain(statusSlot);
      expect(textOf(html)).toBe(
        `${tableResultCountText(0, false, state.noun)}${state.heading}${state.sentence}${state.action}`,
      );
      expect(html).toMatch(new RegExp(`<h2[^>]*>${state.heading}</h2>`));
      // One sentence means one sentence terminator: a second clause cannot hide in the copy.
      expect(state.sentence.match(/[.!?]/g)).toHaveLength(1);
      expect(html.match(/<a\b|<button\b/g)).toHaveLength(1);
      expect(html).toContain(`href="${state.href}"`);
    });
  }

  it("counts in the same words a populated table uses", () => {
    const one = renderToStaticMarkup(<AppsEmptyState count={1} />);

    expect(textOf(one)).toContain(tableResultCountText(1, false, { one: "app", many: "apps" }));
    expect(textOf(one)).toContain("1 app in total.");
  });
});

describe("group providers list", () => {
  it("prints the total in the status slot and the shared empty state when there are no providers", () => {
    mocks.query.mockReturnValue({ data: [], isPending: false, error: null });

    const html = renderToStaticMarkup(<GroupProvidersPage />);

    expect(html).toContain(statusSlot);
    expect(textOf(html)).toContain("0 group providers in total.");
    expect(html).toMatch(/<h2[^>]*>Group providers come first\.<\/h2>/);
    expect(html.match(/href="\/admin\/group-assignments\/new"/g)).toHaveLength(1);
  });

  it("prints the total in the same status slot once a provider exists", () => {
    mocks.query.mockReturnValue({ data: [provider], isPending: false, error: null });

    const html = renderToStaticMarkup(<GroupProvidersPage />);

    expect(html).toContain(statusSlot);
    expect(textOf(html)).toContain("1 group provider in total.");
    expect(html).toContain("admin-resizable-table");
    expect(textOf(html)).not.toContain("Group providers come first.");
  });

  it("states the group rule once and never says the group path can wait", () => {
    mocks.query.mockReturnValue({ data: [], isPending: false, error: null });

    const text = textOf(renderToStaticMarkup(<GroupProvidersPage />));

    expect(text).toContain(
      "Add the provider that reads groups from the directory, then create a group assignment for each group it should grant.",
    );
    expect(text).not.toContain("can wait");
    expect(text).not.toContain("The group path is optional.");
  });
});

describe("group provider delete dialog", () => {
  it("names the object, what the delete removes, and that it cannot be undone", () => {
    const description = groupProviderDeleteDescription({
      name: "Company directory",
      assignmentCount: 0,
    });

    expect(description).toContain("Delete Company directory?");
    expect(description).toContain("Its connection and stored credential are removed");
    expect(description).toContain("This cannot be undone.");
  });

  it("names the group assignments that hold the delete back", () => {
    expect(
      groupProviderDeleteDescription({ name: "Company directory", assignmentCount: 1 }),
    ).toContain("Weldall refuses the delete while 1 group assignment still uses it.");
    expect(
      groupProviderDeleteDescription({ name: "Company directory", assignmentCount: 3 }),
    ).toContain("Weldall refuses the delete while 3 group assignments still use it.");
  });
});
