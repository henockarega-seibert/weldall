import { readFileSync } from "node:fs";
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
// The resources list is a client component with its own queries; this file checks the
// name above it.
vi.mock("../src/app/admin/resources/resources-table", () => ({
  ResourcesTable: () => <p>Resources table</p>,
}));
// A page names itself through an effect a static render never runs, so the mock records
// the name a page hands the chrome. A page that names itself prints the marker; one that
// leaves the name to the chrome prints nothing, which is the point of the check.
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/app/_components/herocrumbs")>()),
  HerocrumbsTitle: ({ title }: { title: string }) => <span data-page-title={title} />,
}));

import { metadata as rootMetadata } from "../src/app/layout";
import {
  AdminPageChrome,
  adminRouteTitle,
  applyDocumentTitle,
} from "../src/app/_components/herocrumbs";
import NotFound, { metadata as notFoundMetadata } from "../src/app/not-found";
import ResourcesPage, { metadata as resourcesMetadata } from "../src/app/admin/resources/page";
import { metadata as skillsMetadata } from "../src/app/admin/skills/page";
import { metadata as scopesMetadata } from "../src/app/admin/scopes/page";
import { metadata as connectorsMetadata } from "../src/app/admin/connectors/page";
import { metadata as connectionsMetadata } from "../src/app/admin/connections/page";

const appSource = (path: string) =>
  readFileSync(new URL(`../src/app/${path}`, import.meta.url), "utf8");

/**
 * The sidebar entries as the reader sees them, read from the source that draws the
 * sidebar. `adminSectionTitles` holds a second copy of these names for the heading and
 * the tab, so comparing the two is what keeps the nav and the page from drifting apart.
 */
const navEntries = [
  ...appSource("_components/admin-frame.tsx").matchAll(
    /\{ label: "([^"]+)", href: "(\/admin[^"]*)"/g,
  ),
].map(([, label, href]) => ({ label, href }));

function navLabelFor(pathname: string): string {
  const entry = navEntries.find((candidate) => candidate.href === pathname);
  if (!entry) throw new Error(`no nav entry opens ${pathname}`);
  return entry.label;
}

const count = (html: string, needle: string) => html.split(needle).length - 1;

function renderChrome(pathname: string, page = <p>page</p>): string {
  mocks.pathname.current = pathname;
  return renderToStaticMarkup(<AdminPageChrome>{page}</AdminPageChrome>);
}

function rootTemplate(): string | undefined {
  const title = rootMetadata.title;
  return typeof title === "object" && title !== null ? title.template : undefined;
}

beforeEach(() => {
  mocks.pathname.current = "/admin";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("admin page names", () => {
  it("names every page the way the nav item that opens it does", () => {
    expect(navEntries.length).toBeGreaterThanOrEqual(16);
    for (const { label, href } of navEntries) {
      expect(adminRouteTitle(href), href).toBe(label);
      const html = renderChrome(href);
      expect(count(html, "<h1"), href).toBe(1);
      expect(html, href).toContain(`${label}</h1>`);
    }
  });

  it("appends the site name to every nav name", () => {
    expect(rootTemplate()).toBe("%s: Weldall");
    for (const { label, href } of navEntries) {
      expect(rootTemplate()?.replace("%s", label), href).toBe(`${label}: Weldall`);
    }
  });

  it("writes the nav name to the tab", () => {
    vi.stubGlobal("document", { title: "" });
    for (const { label, href } of navEntries) {
      applyDocumentTitle(adminRouteTitle(href));
      expect(document.title, href).toBe(`${label}: Weldall`);
    }
  });

  it("leaves a path the nav does not name to its own metadata", () => {
    expect(adminRouteTitle("/admin")).toBeNull();
    expect(adminRouteTitle("/admin/some-future-page")).toBeNull();
  });
});

describe("the resources page", () => {
  it("carries the name of the nav item that opens it", () => {
    const label = navLabelFor("/admin/resources");
    expect(label).toBe("Resources");
    expect(resourcesMetadata.title).toBe(label);
  });

  it("renders one h1 with that name and no heading of its own", () => {
    const label = navLabelFor("/admin/resources");
    const html = renderChrome("/admin/resources", <ResourcesPage />);
    expect(count(html, "<h1")).toBe(1);
    expect(html).toContain(`${label}</h1>`);
    expect(html).toContain("Resources table");
    // The page hands no name to the chrome, so there is no second name to drift.
    expect(html).not.toContain("data-page-title");
    expect(html).not.toContain("Admin ");
  });
});

describe("collections the public directory names differently", () => {
  // The admin keeps one name per collection: the nav label is the h1 and the tab, and
  // the public page's name for the same collection never appears in the admin.
  const collections: [string, string, string, string, Metadata?][] = [
    ["/admin/skills", "Skill registry", "Skills", "admin/skills/page.tsx", skillsMetadata],
    ["/admin/agents", "Shared agents", "All agents", "admin/agents/page.tsx"],
  ];

  it.each(collections)(
    "%s carries %s in the nav, the h1 and the tab",
    (href, name, publicName, page, metadata) => {
      expect(navLabelFor(href)).toBe(name);
      expect(adminRouteTitle(href)).toBe(name);
      if (metadata) expect(metadata.title).toBe(name);
      // A page that named itself would print the marker and could disagree with the nav.
      expect(appSource(page)).not.toContain("HerocrumbsTitle");

      const html = renderChrome(href);
      expect(count(html, "<h1")).toBe(1);
      expect(html).toContain(`${name}</h1>`);
      expect(html).not.toContain(`${publicName}</h1>`);
    },
  );
});

describe("the pages that still qualify their name with Admin", () => {
  // Q55 removes the prefix. These three pages are outside this slice's writes, so the
  // rename lands in their own slices: a renamed page leaves this list, and a page that
  // invents a different qualifier fails here instead of shipping.
  const pages: [string, Metadata][] = [
    ["/admin/scopes", scopesMetadata],
    ["/admin/connectors", connectorsMetadata],
    ["/admin/connections", connectionsMetadata],
  ];

  it.each(pages)(
    "%s is named by its nav item, or keeps only the pending prefix",
    (href, metadata) => {
      const label = navLabelFor(href);
      const title = String(metadata.title);
      if (title === label) return;
      // The prefix is the whole difference: the name after it is the nav label.
      expect(title.toLowerCase()).toBe(`admin ${label.toLowerCase()}`);
    },
  );
});

describe("not-found document title", () => {
  it("reads Page not found: Weldall through the root template", () => {
    expect(notFoundMetadata.title).toBe("Page not found");
    expect(rootTemplate()?.replace("%s", String(notFoundMetadata.title))).toBe(
      "Page not found: Weldall",
    );
  });

  it("renders the not-found page", async () => {
    // The 404 renders the async public shell, which the static renderer rejects.
    const stream = await renderToReadableStream(<NotFound />);
    await stream.allReady;
    expect(await new Response(stream).text()).toContain("Page not found");
  });
});
