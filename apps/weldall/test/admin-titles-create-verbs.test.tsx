import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Button } from "@astryxdesign/core/Button";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: { current: "/admin" } }));

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname.current }));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: "light", toggleMode: vi.fn() }),
}));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
// The toasts belong to a provider this render has none of; the frame is what this file checks.
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
  queueOperationSuccess: vi.fn(),
}));

import { AdminFrame } from "../src/app/_components/admin-frame";
import {
  addVerbLabel,
  AdminPageChrome,
  adminPageTitle,
  adminRouteTitle,
  applyDocumentTitle,
  unifyCreateVerb,
} from "../src/app/_components/herocrumbs";

const appSource = (path: string) =>
  readFileSync(new URL(`../src/app/${path}`, import.meta.url), "utf8");

const count = (html: string, needle: string) => html.split(needle).length - 1;

const navEntries = [
  ...appSource("_components/admin-frame.tsx").matchAll(
    /\{ label: "([^"]+)", href: "(\/admin[^"]*)"/g,
  ),
].map(([, label, href]) => ({ label, href }));

function renderChrome(pathname: string): string {
  mocks.pathname.current = pathname;
  return renderToStaticMarkup(
    <AdminPageChrome>
      <p>page</p>
    </AdminPageChrome>,
  );
}

/** The title constant a page hands the chrome, if it names itself at all. */
function pageTitleConstant(path: string): string | null {
  return appSource(path).match(/const title = "([^"]+)"/)?.[1] ?? null;
}

/** Every admin component that can render a create control. */
function adminSources(): string[] {
  const root = new URL("../src/app/admin/", import.meta.url);
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .map((file) => readFileSync(join(root.pathname, file), "utf8"));
}

beforeEach(() => {
  mocks.pathname.current = "/admin";
});

describe("one name per admin collection", () => {
  it("keeps the nav name when a page qualifies it with Admin", () => {
    expect(navEntries.length).toBeGreaterThanOrEqual(16);
    for (const { label, href } of navEntries) {
      const routeTitle = adminRouteTitle(href);
      expect(adminPageTitle(routeTitle, `Admin ${label}`), href).toBe(label);
      // A page that hands over the plain name reads the same.
      expect(adminPageTitle(routeTitle, label), href).toBe(label);
    }
  });

  it("leaves a name a page gives itself alone", () => {
    expect(adminPageTitle("Skill registry", "Create skill")).toBe("Create skill");
    expect(adminPageTitle("Machine clients", "machines/a1b2c3")).toBe("machines/a1b2c3");
    expect(adminPageTitle("Scopes", null)).toBe("Scopes");
    expect(adminPageTitle(null, "Not found")).toBe("Not found");
  });

  it("renders Connectors and writes Connectors: Weldall for the page that says Admin connectors", () => {
    const label = adminRouteTitle("/admin/connectors");
    expect(label).toBe("Connectors");

    // The page may still qualify its name; only the qualifier goes, never another word.
    const pageTitle = pageTitleConstant("admin/connectors/page.tsx") ?? label;
    if (pageTitle !== label) expect(pageTitle.toLowerCase()).toBe(`admin ${label.toLowerCase()}`);
    expect(adminPageTitle(label, pageTitle)).toBe(label);

    const html = renderChrome("/admin/connectors");
    expect(count(html, "<h1")).toBe(1);
    expect(html).toContain(`${label}</h1>`);
    expect(html).not.toContain("Admin connectors");

    vi.stubGlobal("document", { title: "" });
    applyDocumentTitle(adminPageTitle(label, pageTitle));
    expect(document.title).toBe("Connectors: Weldall");
    vi.unstubAllGlobals();
  });
});

describe("one create verb across the admin", () => {
  it("reads every create control in the admin with that verb", () => {
    const labels = adminSources()
      .flatMap((source) => [...source.matchAll(/label="((?:Create|Register)\b[^"]*)"/g)])
      .map(([, label]) => label);

    expect(labels.length).toBeGreaterThanOrEqual(6);
    for (const label of labels) expect(addVerbLabel(label), label).toMatch(/^Add\b/);
  });

  it("names the object and nothing else", () => {
    expect(addVerbLabel("Create resource")).toBe("Add resource");
    expect(addVerbLabel("Register machine")).toBe("Add machine");
    expect(addVerbLabel("Create a group assignment")).toBe("Add a group assignment");
    expect(addVerbLabel("Add connector")).toBe("Add connector");
    // Not a create control, and not a word that only starts like one.
    expect(addVerbLabel("Delete scope")).toBe("Delete scope");
    expect(addVerbLabel("Find scopes")).toBe("Find scopes");
    expect(addVerbLabel("Creates nothing")).toBe("Creates nothing");
  });

  it("renders a create action as Add and its object", () => {
    const html = renderToStaticMarkup(unifyCreateVerb(<Button label="Create resource" />));

    expect(html).toContain(">Add resource<");
    expect(html).not.toContain("Create resource");
  });

  it("reaches a control nested in the action row", () => {
    const html = renderToStaticMarkup(
      unifyCreateVerb(
        <div className="admin-table-action-row">
          <Button label="Register machine" />
        </div>,
      ),
    );

    expect(html).toContain("Add machine");
  });

  it("leaves the actions beside it alone", () => {
    const html = renderToStaticMarkup(
      unifyCreateVerb(
        <div className="admin-table-action-row">
          <Button label="Delete scope" />
          <Button label="Create scope" />
        </div>,
      ),
    );

    expect(html).toContain("Delete scope");
    expect(html).toContain("Add scope");
  });
});

const renderFrame = () =>
  renderToStaticMarkup(
    <AdminFrame>
      <p>page</p>
    </AdminFrame>,
  );

const mainTagOf = (html: string) => html.match(/<[a-z]+[^>]*role="main"[^>]*>/)?.[0] ?? "";

describe("the admin shell landmarks", () => {
  it("renders one main region carrying one id", () => {
    const html = renderFrame();

    expect(count(html, 'role="main"')).toBe(1);
    expect(count(mainTagOf(html), "id=")).toBe(1);
  });

  it("points its one skip link at that id", () => {
    const html = renderFrame();
    const id = mainTagOf(html).match(/id="([^"]+)"/)?.[1];

    expect(id).toBeTruthy();
    expect(count(html, 'data-testid="skip-to-content"')).toBe(1);
    expect(count(html, `href="#${id}"`)).toBe(1);
  });

  it("names the navigation once", () => {
    const html = renderFrame();
    const navTags = html.match(/<nav\b[^>]*>/g) ?? [];

    expect(count(html, 'role="navigation"')).toBe(navTags.length);
    expect(navTags.length).toBe(1);
    expect(count(navTags[0], "aria-label=")).toBe(1);
  });
});
