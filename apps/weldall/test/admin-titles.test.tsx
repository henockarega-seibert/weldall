import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: { current: "/admin" } }));

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname.current }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("../src/app/providers", () => ({ Providers: () => null }));

import { metadata as rootMetadata } from "../src/app/layout";
import {
  AdminPageChrome,
  adminRouteTitle,
  applyDocumentTitle,
} from "../src/app/_components/herocrumbs";
import NotFound, { metadata as notFoundMetadata } from "../src/app/not-found";

// Every admin path the chrome names, with the herocrumb title it renders.
const adminRoutes: [string, string][] = [
  ["/admin/audit", "Audit logs"],
  ["/admin/connectors", "Connectors"],
  ["/admin/users", "Users"],
  ["/admin/client-policies", "Client policies"],
  ["/admin/group-providers", "Group providers"],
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

describe("not-found document title", () => {
  it("reads Not found: Weldall through the root template", () => {
    expect(notFoundMetadata.title).toBe("Not found");
    expect(rootTemplate()?.replace("%s", String(notFoundMetadata.title))).toBe(
      "Not found: Weldall",
    );
  });

  it("renders the not-found page", () => {
    expect(renderToStaticMarkup(<NotFound />)).toContain("Page not found");
  });
});
