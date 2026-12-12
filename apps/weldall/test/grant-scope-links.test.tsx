import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  isAdminEmail: vi.fn(),
  requireAdminUser: vi.fn(),
  searchParams: "",
  resources: [] as {
    key: string;
    name: string;
    resourceIdentifier: string;
    scopes: { scope: { description: string; key: string } }[];
  }[],
  // The deployment's scope catalogue, the whitelist the checklist renders.
  scopeCatalog: [
    { id: "scope-1", key: "contracts:approve", description: "Approve contract changes" },
    { id: "scope-2", key: "contracts:draft", description: "Draft and revise contracts" },
    { id: "scope-3", key: "contracts:read", description: "Read contracts and obligations" },
  ],
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(mocks.searchParams),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/admin/service", () => ({
  ADMIN_SCOPE_KEY: "weldall:administer",
  isAdminEmail: mocks.isAdminEmail,
  requireAdminUser: mocks.requireAdminUser,
}));
vi.mock("@/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ dark: "", light: "" }),
}));
vi.mock("@/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("@/server/apps/service", () => ({ appsOffered: async () => false }));
// A reader who holds no resource scope, so every scope the resource publishes is missing.
vi.mock("@/server/policy/resources", () => ({ effectiveScopesFor: async () => [] }));
vi.mock("@/server/statistics/access", () => ({ canViewStatistics: async () => false }));
vi.mock("@weldall/db", () => ({
  db: { downstreamResource: { findMany: async () => mocks.resources } },
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { email: "admin@example.com" } } }) },
}));
// Each query asks for its own options, so the key is what tells the mocked results apart.
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string) => ({ key });
  const mutationOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        assignments: {
          delete: { mutationOptions },
          get: { queryOptions: () => queryOptions("assignment") },
          replace: { mutationOptions },
        },
        scopes: { options: { queryOptions: () => queryOptions("scopes") } },
        resources: { list: { queryOptions: () => queryOptions("resources") } },
        users: { get: { queryOptions: () => queryOptions("viewer") } },
      },
    }),
  };
});
vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({
    isPending: false,
    mutate: vi.fn(),
    mutateAsync: vi.fn(async () => undefined),
    reset: vi.fn(),
  }),
  useQuery: (options: { key: string }) =>
    options.key === "scopes"
      ? { data: mocks.scopeCatalog, error: null, isPending: false }
      : options.key === "resources"
        ? { data: { items: [], total: 0 }, error: null, isPending: false }
        : options.key === "viewer"
          ? { data: { access: { effectiveScopes: [] } }, error: null, isPending: false }
          : { data: undefined, error: null, isPending: false },
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
// The real action row portals into the page header, which no static render has; keep its children.
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) =>
    createElement("div", null, children),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
// The directory shells around the resource row are not what these assertions are about.
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children?: ReactNode }) =>
    createElement("header", null, children),
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));

import {
  AssignmentDetail,
  preselectedScopeKeys,
} from "../src/app/admin/assignments/assignment-detail";
import {
  ASSIGNMENTS_ROUTE,
  NEW_ASSIGNMENT_ROUTE,
  grantScopeHref,
} from "../src/app/_components/grant-scope-href";
import { GrantScopeLink } from "../src/app/_components/request-access";
import { SkillCard } from "../src/app/_components/skill-directory";
import ResourcesPage from "../src/app/resources/page";

const administrator = "admin@example.com";
/** A skill card that names two missing scopes, the way 45 of the locked cards in the capture do. */
const skillScopes = ["expenses:approve", "expenses:read"];
/** A resource that publishes three scopes, the shape finding S-theo-1 measured on /resources. */
const resourceScopes = ["contracts:approve", "contracts:draft", "contracts:read"];

/** Every `href` a rendered surface prints, in document order, with the HTML escapes undone. */
function hrefsIn(html: string): string[] {
  return [...html.matchAll(/href="([^"]*)"/g)].map((match) =>
    (match[1] ?? "").replaceAll("&amp;", "&"),
  );
}

/** The `scope` keys a link carries, read the way the browser and the form read them. */
function scopeKeysIn(href: string): string[] {
  return new URL(href, "https://weldall.test").searchParams.getAll("scope");
}

/** The shape this slice repaired: a grant link that names only the first missing scope. */
function firstScopeOnlyHref(route: string, scopes: readonly string[]): string {
  return `${route}?scope=${scopes[0]}`;
}

function lockedSkill() {
  return {
    available: false,
    missingScopes: skillScopes,
    preview: "",
    requiredScopes: skillScopes,
    slug: "expense-review",
    source: { type: "admin" as const },
    title: "Review expenses",
    updatedAt: "2026-01-01T00:00:00.000Z",
    visibility: "DEFAULT" as const,
  };
}

/** The skill card's grant link, the surface a reader taps on /skills. */
function skillCardHref(): string {
  const html = renderToStaticMarkup(
    createElement(SkillCard, {
      animationOrder: 0,
      canGrant: true,
      email: administrator,
      isRequestOpen: false,
      isRequested: false,
      onToggleRequest: () => undefined,
      retrievalCount: 0,
      skill: lockedSkill(),
    }),
  );
  return hrefsIn(html).find((href) => href.startsWith(NEW_ASSIGNMENT_ROUTE)) ?? "";
}

/** The resource row's grant link, the surface a reader taps on /resources. */
async function resourceRowHref(): Promise<string> {
  const html = renderToStaticMarkup(await ResourcesPage({ searchParams: Promise.resolve({}) }));
  return hrefsIn(html).find((href) => href.startsWith(NEW_ASSIGNMENT_ROUTE)) ?? "";
}

/** The new-assignment form as a grant link opens it. */
function assignmentFormMarkup(searchParams = ""): string {
  mocks.searchParams = searchParams;
  return renderToStaticMarkup(createElement(AssignmentDetail, { assignmentId: null }));
}

beforeEach(() => {
  mocks.getSession.mockResolvedValue({ user: { email: administrator, id: "user-1" } });
  mocks.isAdminEmail.mockResolvedValue(true);
  mocks.requireAdminUser.mockResolvedValue({ email: administrator, id: "user-1" });
  mocks.resources = [
    {
      key: "contracts",
      name: "Contract Service",
      resourceIdentifier: "https://contracts.example.test",
      scopes: resourceScopes.map((key) => ({
        scope: { description: `Scope ${key}`, key },
      })),
    },
  ];
});

describe("the grant href", () => {
  it("carries every scope a skill names, not only the first", () => {
    const href = grantScopeHref(skillScopes);

    expect(scopeKeysIn(href)).toEqual(skillScopes);
    expect(scopeKeysIn(href)).toHaveLength(2);
    // The measured defect: a link naming the first scope alone leaves the skill locked.
    expect(href).not.toBe(firstScopeOnlyHref(ASSIGNMENTS_ROUTE, skillScopes));
    expect(href).not.toBe(firstScopeOnlyHref(NEW_ASSIGNMENT_ROUTE, skillScopes));
  });

  it("carries every scope a resource publishes, not only the first", () => {
    const href = grantScopeHref(resourceScopes);

    expect(scopeKeysIn(href)).toEqual(resourceScopes);
    expect(scopeKeysIn(href)).toHaveLength(3);
    expect(href).not.toBe(firstScopeOnlyHref(NEW_ASSIGNMENT_ROUTE, resourceScopes));
  });

  it("sends a link with no key to the assignment list instead of an empty filter", () => {
    expect(grantScopeHref([])).toBe(ASSIGNMENTS_ROUTE);
  });

  it("names in the link text exactly the keys the destination carries", () => {
    const html = renderToStaticMarkup(createElement(GrantScopeLink, { scopes: skillScopes }));

    expect(html).toContain("Grant expenses:approve, expenses:read in scope assignments");
    expect(hrefsIn(html)).toEqual([grantScopeHref(skillScopes)]);
    expect(scopeKeysIn(hrefsIn(html)[0] ?? "")).toEqual(skillScopes);
  });
});

describe("the two surfaces that offer the grant", () => {
  it("links the skill card through the shared helper with both missing scopes", () => {
    const href = skillCardHref();

    expect(href).not.toBe("");
    expect(href).toBe(grantScopeHref(skillScopes));
    expect(scopeKeysIn(href)).toEqual(skillScopes);
  });

  it("links the resource row through the shared helper with all three scopes", async () => {
    const href = await resourceRowHref();

    expect(href).not.toBe("");
    expect(href).toBe(grantScopeHref(resourceScopes));
    expect(scopeKeysIn(href)).toEqual(resourceScopes);
  });
});

describe("the assignments form", () => {
  it("preselects every scope the grant link carries", () => {
    const query = grantScopeHref(skillScopes).split("?")[1] ?? "";
    const html = assignmentFormMarkup(query);

    expect(html).toContain(`2 of ${mocks.scopeCatalog.length} selected`);
  });

  it("preselects nothing when the form is opened without a grant link", () => {
    const html = assignmentFormMarkup();

    expect(html).toContain(`0 of ${mocks.scopeCatalog.length} selected`);
  });

  it("keeps the order the link named and drops blanks and repeats", () => {
    expect(
      preselectedScopeKeys([" expenses:read", "", "expenses:read", "expenses:approve "]),
    ).toEqual(["expenses:read", "expenses:approve"]);
  });
});
