import type { Metadata } from "next";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: { current: "/admin" } }));

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname.current }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}));
vi.mock("../src/app/providers", () => ({ Providers: () => null }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: vi.fn() } } }));
vi.mock("@/server/admin/service", () => ({ isAdminEmail: () => false }));
vi.mock("@/server/statistics/access", () => ({ canViewStatistics: () => false }));
vi.mock("@/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("@/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("@/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("@astryxdesign/core/Avatar", () => ({ Avatar: () => null }));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));

import { metadata as rootMetadata } from "../src/app/layout";
import {
  AdminPageChrome,
  adminRouteTitle,
  applyDocumentTitle,
} from "../src/app/_components/herocrumbs";
import NotFound, { metadata as notFoundMetadata } from "../src/app/not-found";
import { metadata as resourcesMetadata } from "../src/app/admin/resources/page";
import { metadata as scopesMetadata } from "../src/app/admin/scopes/page";
import { metadata as connectorsMetadata } from "../src/app/admin/connectors/page";
import { metadata as connectionsMetadata } from "../src/app/admin/connections/page";

// Every admin path the chrome names, with the herocrumb title it renders.
// The four pages below set their own title, so for them this is the fallback
// the tab starts from before the page's override applies.
const adminRoutes: [string, string][] = [
  ["/admin/audit", "Audit logs"],
  ["/admin/connectors", "Connectors"],
  ["/admin/users", "Users"],
  ["/admin/client-policies", "Client policies"],
  ["/admin/group-providers", "Group providers"],
];

// Admin pages whose name a public page already uses, with the public title they
// would otherwise collide with (E18: two open tabs must stay distinguishable).
const qualifiedAdminPages: [string, string, Metadata][] = [
  ["Admin resources", "Resources", resourcesMetadata],
  ["Admin scopes", "Scopes", scopesMetadata],
  ["Admin connectors", "Connectors", connectorsMetadata],
  ["Admin connections", "Connections", connectionsMetadata],
];

function rootTemplate(): string | undefined {
  const title = rootMetadata.title;
  return typeof title === "object" && title !== null ? title.template : undefined;
}

function renderChrome(pathname: string): string {
  mocks.pathname.current = pathname;
  return renderToStaticMarkup(
    <AdminPageChrome>
      <p>page</p>
    </AdminPageChrome>,
  );
}

beforeEach(() => {
  mocks.pathname.current = "/admin";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("admin document titles", () => {
  it.each(adminRoutes)("resolves %s to the title the page renders", (pathname, title) => {
    expect(adminRouteTitle(pathname)).toBe(title);
    expect(renderChrome(pathname)).toContain(`${title}</h1>`);
  });

  it("appends the site name to the resolved title", () => {
    expect(rootTemplate()).toBe("%s: Weldall");
    for (const [pathname, title] of adminRoutes) {
      expect(rootTemplate()?.replace("%s", String(adminRouteTitle(pathname)))).toBe(
        `${title}: Weldall`,
      );
    }
  });

  it("writes the resolved title to the tab", () => {
    vi.stubGlobal("document", { title: "" });
    for (const [pathname, title] of adminRoutes) {
      applyDocumentTitle(adminRouteTitle(pathname));
      expect(document.title).toBe(`${title}: Weldall`);
    }
  });

  it("leaves admin paths without a herocrumb title to their own metadata", () => {
    expect(adminRouteTitle("/admin")).toBeNull();
    expect(adminRouteTitle("/admin/some-future-page")).toBeNull();
  });
});

describe("admin titles that collide with a public page name", () => {
  it.each(qualifiedAdminPages)("qualifies %s as an admin page", (title, publicTitle, metadata) => {
    expect(metadata.title).toBe(title);
    expect(title.startsWith("Admin ")).toBe(true);
    expect(title).not.toBe(publicTitle);
  });

  it("keeps the site-name template on the qualified titles", () => {
    for (const [title] of qualifiedAdminPages) {
      expect(rootTemplate()?.replace("%s", title)).toBe(`${title}: Weldall`);
    }
  });

  it("gives every qualified page a title of its own", () => {
    const titles = qualifiedAdminPages.map(([title]) => title);
    expect(new Set(titles).size).toBe(titles.length);
  });
});

describe("not-found document title", () => {
  it("reads Not found: Weldall through the root template", () => {
    expect(notFoundMetadata.title).toBe("Not found");
    expect(rootTemplate()?.replace("%s", String(notFoundMetadata.title))).toBe(
      "Not found: Weldall",
    );
  });

  it("renders the not-found page", async () => {
    // The 404 renders the async public shell, which the static renderer rejects.
    const stream = await renderToReadableStream(<NotFound />);
    await stream.allReady;
    expect(await new Response(stream).text()).toContain("Page not found");
  });
});
