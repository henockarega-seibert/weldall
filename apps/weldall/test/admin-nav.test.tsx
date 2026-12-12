import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: { current: "/admin" } }));

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname.current }));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: "light", toggleMode: vi.fn() }),
}));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
// The toasts belong to a provider this render has none of; the nav is what this file checks.
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
  queueOperationSuccess: vi.fn(),
}));
// The appearance form is a client page with its own query client; this file checks the page frame.
vi.mock("../src/app/admin/cli/cli-settings", () => ({
  CliSettings: () => <p>Appearance form</p>,
}));
// The page sets its title through the admin chrome, whose override lands in an
// effect the static renderer never runs; the mock records what the page passes.
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/app/_components/herocrumbs")>()),
  HerocrumbsTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

import { AdminFrame, focusSkipTarget } from "../src/app/_components/admin-frame";
import CliPage, { metadata as cliMetadata } from "../src/app/admin/cli/page";

const renderFrame = () =>
  renderToStaticMarkup(
    <AdminFrame>
      <p>page</p>
    </AdminFrame>,
  );

beforeEach(() => {
  mocks.pathname.current = "/admin";
});

describe("admin navigation", () => {
  it("offers statistics to the administrator who opens it", () => {
    const html = renderFrame();
    expect(html).toContain('href="/statistics"');
    expect(html).toContain("Statistics");
    // Inside the navigation landmark, not in the page it opens.
    expect(html.indexOf('href="/statistics"')).toBeLessThan(html.indexOf('role="main"'));
  });

  it("names the CLI page once across sidebar, heading and tab", () => {
    mocks.pathname.current = "/admin/cli";
    const html = renderFrame();
    expect(html).toContain("CLI");
    expect(html).not.toContain("CLI branding");

    expect(cliMetadata.title).toBe("CLI");
    expect(renderToStaticMarkup(<CliPage />)).toContain("<h1>CLI</h1>");
  });
});

describe("admin navigation headings", () => {
  const count = (html: string, needle: string) => html.split(needle).length - 1;

  it("drops a group heading that repeats the one item beneath it", () => {
    const html = renderFrame();

    // The Audit group holds only "Audit logs", and the Overview group's first item is "Overview".
    expect(html).not.toContain(">Audit<");
    expect(count(html, ">Overview<")).toBe(1);
  });

  it("keeps the heading over a group that holds more than one item", () => {
    const html = renderFrame();

    for (const group of ["Access", "Identity", "Content", "Integrations"]) {
      expect(html).toContain(`>${group}<`);
    }
  });
});

describe("admin skip link", () => {
  it("points at the landmark the shell renders", () => {
    const html = renderFrame();
    expect(html).toContain('href="#astryx-app-shell-main"');
    expect(html).toContain('role="main"');
    expect(html).toContain('id="astryx-app-shell-main"');
  });

  it("makes that landmark a focus stop", () => {
    const main = { tabIndex: 0 };
    const selectors: string[] = [];
    focusSkipTarget({
      querySelector: (selector: string) => {
        selectors.push(selector);
        return main;
      },
    } as unknown as ParentNode);
    expect(selectors).toEqual(["#astryx-app-shell-main"]);
    expect(main.tabIndex).toBe(-1);
  });

  it("leaves a page without that landmark alone", () => {
    expect(() =>
      focusSkipTarget({ querySelector: () => null } as unknown as ParentNode),
    ).not.toThrow();
  });
});
