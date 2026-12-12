import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: { current: "/admin" } }));

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname.current }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}));
vi.mock("../src/app/providers", () => ({ Providers: () => null }));
// The audit table is a client component with its own queries; this file checks the name above it.
vi.mock("../src/app/admin/audit/audit-events-table", () => ({ AuditEventsTable: () => null }));

import {
  AdminPageChrome,
  adminRouteTitle,
  applyDocumentTitle,
} from "../src/app/_components/herocrumbs";
import AuditPage, { metadata as auditMetadata } from "../src/app/admin/audit/page";
import { metadata as rootMetadata } from "../src/app/layout";

const appSource = (path: string) =>
  readFileSync(new URL(`../src/app/${path}`, import.meta.url), "utf8");

/**
 * The sidebar entries as the reader sees them, read from the source that draws the sidebar. The
 * nav label is the name a collection answers to, so every other surface is compared against it.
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

/** The page file the nav entry opens. */
const pageFile = (href: string) => `admin/${href.slice("/admin/".length)}/page.tsx`;
const pageSource = (href: string) => appSource(pageFile(href));

/**
 * The one name a page hands Next as its document title, or null when the page leaves the name to
 * the admin chrome's table. Both house forms resolve here: an inline literal and a named constant.
 */
function declaredTitle(source: string): string | null {
  const metadata = source.match(/export const metadata: Metadata = \{ title(?:: "([^"]+)")? \};/);
  if (!metadata) return null;
  if (metadata[1]) return metadata[1];
  return source.match(/const title = "([^"]+)";/)?.[1] ?? null;
}

const count = (html: string, needle: string) => html.split(needle).length - 1;

function renderChrome(pathname: string): string {
  mocks.pathname.current = pathname;
  return renderToStaticMarkup(
    <AdminPageChrome>
      <p>page</p>
    </AdminPageChrome>,
  );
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

describe("the audit page's one name", () => {
  it("reads the nav's name in the heading and the tab", () => {
    const label = navLabelFor("/admin/audit");
    expect(label).toBe("Audit logs");
    expect(adminRouteTitle("/admin/audit")).toBe(label);
    expect(auditMetadata.title).toBe(label);

    const html = renderChrome("/admin/audit");
    expect(count(html, "<h1")).toBe(1);
    expect(html).toContain(`${label}</h1>`);

    vi.stubGlobal("document", { title: "" });
    applyDocumentTitle(adminRouteTitle("/admin/audit"));
    expect(document.title).toBe(`${label}: Weldall`);
  });

  it("declares that name once and names its own log region the same way", () => {
    expect(declaredTitle(pageSource("/admin/audit"))).toBe("Audit logs");

    const html = renderToStaticMarkup(<AuditPage />);
    // The chrome owns the page's only h1, so the page adds no heading of its own.
    expect(html).not.toContain("<h1");
    // The region names the log the page is named for, not a second object.
    expect(html).toMatch(/audit log/i);
  });
});

describe("every admin page's one name", () => {
  it("reads the same in the nav, the heading and the tab", () => {
    expect(navEntries.length).toBeGreaterThanOrEqual(16);
    expect(rootTemplate()).toBe("%s: Weldall");
    vi.stubGlobal("document", { title: "" });

    for (const { label, href } of navEntries) {
      const file = pageFile(href);
      expect(existsSync(new URL(`../src/app/${file}`, import.meta.url)), href).toBe(true);
      const source = appSource(file);
      expect(adminRouteTitle(href), href).toBe(label);
      // A page either declares the nav's name once or leaves the name to the chrome's table.
      expect(declaredTitle(source) ?? label, href).toBe(label);
      // A page that hands the chrome its own heading may not hand it a second, different literal.
      expect(source.match(/HerocrumbsTitle title="([^"]+)"/)?.[1] ?? label, href).toBe(label);

      const html = renderChrome(href);
      expect(count(html, "<h1"), href).toBe(1);
      expect(html, href).toContain(`${label}</h1>`);

      applyDocumentTitle(adminRouteTitle(href));
      expect(document.title, href).toBe(rootTemplate()?.replace("%s", label));
    }
  });

  it("declares the overview's name once, though the nav does not open it", () => {
    expect(declaredTitle(appSource("admin/page.tsx"))).toBe("Overview");
  });
});
