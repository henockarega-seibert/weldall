import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pathname: { current: "/admin" },
  providers: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname.current,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: mocks.providers, error: null, isPending: false }),
}));
vi.mock("@/server/auth/auth", () => ({
  auth: { api: { getSession: async () => ({ user: { id: "admin-1" } }) } },
}));
vi.mock("@/server/admin/login-providers", () => ({
  listLoginProviders: async () => mocks.providers,
}));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: "light", toggleMode: vi.fn() }),
}));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
  queueOperationSuccess: vi.fn(),
}));

import { ADMIN_FILTER_VERB, AdminFrame, filterNavGroups } from "../src/app/_components/admin-frame";
import Page from "../src/app/admin/login-providers/page";

const enabledProvider = {
  id: "00000000-0000-4000-8000-000000000003",
  name: "Company",
  buttonLabel: "Continue with SSO",
  buttonColor: "#2563eb",
  sortOrder: 10,
  issuer: "https://login.acme.com",
  allowedEmailDomains: ["acme.com"],
  enabled: true,
  hasClientSecret: true,
  management: { type: "manual" },
};

const renderFrame = () =>
  renderToStaticMarkup(
    <AdminFrame>
      <p>page</p>
    </AdminFrame>,
  );

const ADMIN_ROOT = new URL("../src/app/admin/", import.meta.url);

/** Every admin component, so the filter scan reads the whole surface and not a list kept by hand. */
function adminSources(): { path: string; source: string }[] {
  return readdirSync(ADMIN_ROOT, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .map((file) => ({ path: file, source: readFileSync(join(ADMIN_ROOT.pathname, file), "utf8") }));
}

/**
 * The verb each page filter opens with. A page filter renders into the hero action row, which is
 * where a reader meets it; the permission and icon pickers inside a dialog are not page filters.
 */
function pageFilterVerbs(): { path: string; verb: string }[] {
  return adminSources()
    .filter(({ source }) => source.includes("<HerocrumbsActions"))
    .flatMap(({ path, source }) =>
      [...source.matchAll(/(?:label|placeholder)="(Find|Search|Filter)\b/g)].map(([, verb]) => ({
        path,
        verb: verb ?? "",
      })),
    );
}

beforeEach(() => {
  mocks.pathname.current = "/admin";
  mocks.providers = [];
});

describe("the admin shell's search", () => {
  it("carries a filter in the navigation that names its verb", () => {
    const html = renderFrame();

    expect(html).toContain(`>${ADMIN_FILTER_VERB} admin pages<`);
    expect(html).toContain(`placeholder="${ADMIN_FILTER_VERB} admin pages…"`);
    // In the navigation, ahead of the page it filters.
    const search = html.indexOf(`${ADMIN_FILTER_VERB} admin pages`);
    expect(html.indexOf('role="navigation"')).toBeLessThan(search);
    expect(search).toBeLessThan(html.indexOf('role="main"'));
  });

  it("keeps the pages a query names and drops the rest", () => {
    const sections = filterNavGroups("login");

    expect(sections).toHaveLength(1);
    expect(sections[0]?.items.map((item) => item.label)).toEqual(["Login providers"]);
    expect(filterNavGroups("zzz")).toEqual([]);
    expect(filterNavGroups("   ")).toEqual(filterNavGroups(""));
    expect(filterNavGroups("").length).toBeGreaterThanOrEqual(5);
  });

  it("reads the whole admin once the query is cleared", () => {
    const all = filterNavGroups("").flatMap((group) => group.items.map((item) => item.href));

    expect(all).toHaveLength(16);
    expect(all).toContain("/admin/login-providers");
    expect(filterNavGroups("audit").flatMap((group) => group.items)).toHaveLength(1);
  });
});

describe("one filter verb across the admin pages", () => {
  it("opens every page filter with the shell's verb", () => {
    const verbs = pageFilterVerbs();

    expect(new Set(verbs.map(({ path }) => path)).size).toBeGreaterThanOrEqual(8);
    for (const { path, verb } of verbs) expect(verb, path).toBe(ADMIN_FILTER_VERB);
  });
});

describe("the login-providers legend", () => {
  it("keeps the status definitions behind a help control", async () => {
    mocks.providers = [enabledProvider];
    const html = renderToStaticMarkup(await Page());
    const summary = html.indexOf("<summary");

    expect(summary).toBeGreaterThan(-1);
    expect(html).toContain("What the Status column can say");
    expect(summary).toBeLessThan(html.indexOf('aria-label="Login provider status legend"'));
  });

  it("names only the states the table shows", async () => {
    mocks.providers = [enabledProvider];
    const enabledHtml = renderToStaticMarkup(await Page());
    expect(enabledHtml).toContain('data-status="enabled"');
    expect(enabledHtml).not.toContain('data-status="disabled"');

    mocks.providers = [{ ...enabledProvider, enabled: false }];
    const disabledHtml = renderToStaticMarkup(await Page());
    expect(disabledHtml).toContain('data-status="disabled"');
    expect(disabledHtml).not.toContain('data-status="enabled"');
  });

  it("explains both states when the table has no row to read", async () => {
    const html = renderToStaticMarkup(await Page());

    expect(html).toContain('aria-label="Login provider status legend"');
    expect(html).toContain('data-status="enabled"');
    expect(html).toContain('data-status="disabled"');
  });
});
