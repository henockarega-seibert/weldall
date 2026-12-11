import { readFileSync, readdirSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: { current: "/admin" } }));

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname.current }));
// The audit table is a client component with its own queries; this file checks the name above it.
vi.mock("../src/app/admin/audit/audit-events-table", () => ({ AuditEventsTable: () => null }));

import {
  AdminPageChrome,
  adminDocumentTitle,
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

/**
 * The document titles the public pages declare, read from the page files themselves. A public page
 * names itself once, either on one line or across three, so the match allows the newlines between.
 */
function publicPageTitles(): string[] {
  const root = new URL("../src/app/", import.meta.url);
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      let source: string;
      try {
        source = readFileSync(new URL(`${entry.name}/page.tsx`, root), "utf8");
      } catch {
        return [];
      }
      const title = source.match(/export const metadata: Metadata = \{\s*title: "([^"]+)"/)?.[1];
      return title ? [title] : [];
    });
}

/** The title the admin chrome writes to the tab for a collection. */
function tabTitle(href: string): string | null {
  const routeTitle = adminRouteTitle(href);
  return adminDocumentTitle(routeTitle, routeTitle);
}

function rootTemplate(): string | undefined {
  const title = rootMetadata.title;
  return typeof title === "object" && title !== null ? title.template : undefined;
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

beforeEach(() => {
  mocks.pathname.current = "/admin";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the audit page's one name", () => {
  it("reads that name in the nav, the heading and the tab", () => {
    const label = navLabelFor("/admin/audit");
    expect(label).toBe("Audit logs");
    expect(adminRouteTitle("/admin/audit")).toBe(label);
    expect(auditMetadata.title).toBe(label);

    const html = renderChrome("/admin/audit");
    expect(count(html, "<h1")).toBe(1);
    expect(html).toContain(`${label}</h1>`);

    // The tab carries the nav's name unqualified: no public page answers to it, so there is
    // nothing to disambiguate.
    vi.stubGlobal("document", { title: "" });
    applyDocumentTitle(tabTitle("/admin/audit"));
    expect(document.title).toBe(`${label}: Weldall`);
  });

  it("declares that name once and never names the log another way", () => {
    const source = appSource("admin/audit/page.tsx");
    // One constant, and the metadata hands exactly that constant to Next.
    expect([...source.matchAll(/const title = "([^"]+)";/g)]).toHaveLength(1);
    expect(source).toContain('const title = "Audit logs";');
    expect(source).toContain("export const metadata: Metadata = { title };");

    const html = renderToStaticMarkup(<AuditPage />);
    // The chrome owns the page's only h1, so the page adds no heading of its own.
    expect(html).not.toContain("<h1");
    // The one heading the page does add names the log the page is named for, and nothing else.
    const headings = [...html.matchAll(/<h([2-6])[^>]*>([\s\S]*?)<\/h\1>/g)].map(
      ([, , text]) => text,
    );
    expect(headings).toHaveLength(1);
    expect(headings[0]).toMatch(/audit log/i);
  });
});

describe("no two admin routes share a document title", () => {
  it("gives every collection a name of its own", () => {
    expect(navEntries.length).toBeGreaterThanOrEqual(16);
    const titles = navEntries.map(({ href }) => tabTitle(href));
    expect(new Set(titles).size).toBe(titles.length);
    // The overview is not a nav entry and is named by its own page.
    expect(adminRouteTitle("/admin")).toBeNull();
  });

  it("names no collection the way a public page names itself", () => {
    const publicTitles = publicPageTitles();
    // The three collections a public page also carries are the ones S52 measured.
    expect(publicTitles).toEqual(expect.arrayContaining(["Connectors", "Resources", "Scopes"]));

    for (const { label, href } of navEntries) {
      expect(publicTitles, href).not.toContain(tabTitle(href));
      // The heading keeps the nav's name; only the tab says which side of the product it is.
      expect(adminRouteTitle(href), href).toBe(label);
      expect(renderChrome(href), href).toContain(`${label}</h1>`);
    }
  });

  it("qualifies a collection's tab exactly when a public page shares its name", () => {
    const publicTitles = publicPageTitles();
    expect(rootTemplate()).toBe("%s: Weldall");
    vi.stubGlobal("document", { title: "" });

    for (const { label, href } of navEntries) {
      const title = tabTitle(href);
      const shared = publicTitles.includes(label);
      expect(title, href).toBe(shared ? `Admin ${label}` : label);

      applyDocumentTitle(title);
      expect(document.title, href).toBe(rootTemplate()?.replace("%s", title ?? ""));
    }
  });

  it("leaves a page that names a specific object alone", () => {
    // A detail page names its own object, which no collection and no public page carries.
    expect(adminDocumentTitle("Machine clients", "Development expenses reader")).toBe(
      "Development expenses reader",
    );
    expect(adminDocumentTitle("Skill registry", "Create skill")).toBe("Create skill");
    expect(adminDocumentTitle(null, "Page not found")).toBe("Page not found");
  });
});
