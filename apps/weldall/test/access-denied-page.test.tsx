import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The real PublicPage is an async server component that resolves the session, so the test
// renders the shell it wraps the page in instead.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => (
    <div className="public-page">
      <header className="directory-header" />
      <main className="public-page-main">{children}</main>
    </div>
  ),
}));

import AccessDeniedPage, { metadata } from "../src/app/access-denied/page";

function render() {
  return renderToStaticMarkup(<AccessDeniedPage />);
}

describe("access denied page", () => {
  it("renders inside the directory shell", () => {
    const html = render();
    const main = html.indexOf('class="public-page-main"');

    expect(html).toContain('class="public-page"');
    expect(html).toContain('class="directory-header"');
    expect(main).toBeGreaterThan(-1);
    expect(html.indexOf("Administrator access required")).toBeGreaterThan(main);
  });

  it("keeps the heading and the sign out button", () => {
    const html = render();

    expect(html).toContain("Administrator access required");
    expect(html).toContain("Sign out");
  });

  it("names the missing scope and says an administrator must grant it", () => {
    const html = render();

    expect(html).toContain("weldall:administer");
    expect(html).toContain("An administrator must grant it");
    expect(html).not.toContain("bootstrap");
  });

  it("links back to the skill directory", () => {
    expect(render()).toContain('href="/skills"');
  });

  it("sets the tab title", () => {
    expect(metadata.title).toBe("Access denied");
  });
});
