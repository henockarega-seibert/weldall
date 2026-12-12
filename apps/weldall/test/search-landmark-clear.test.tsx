import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/skills",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: () => [{ q: "" }, vi.fn()],
}));

import {
  DirectoryPrimitiveSearch,
  PrimitiveSearchField,
} from "../src/app/_components/directory-primitive-search";
import { SkillDirectorySearch } from "../src/app/_components/skill-directory";

/** The markup inside the page's `<search>` landmark, so a test can say what the landmark holds. */
function searchLandmark(html: string): string {
  const landmark = html.match(/<search\b[^>]*>([\s\S]*?)<\/search>/u);
  expect(landmark).not.toBeNull();
  return landmark?.[1] ?? "";
}

describe("S43 the search field is a landmark", () => {
  it("renders the palette's field inside a search landmark", () => {
    const html = renderToStaticMarkup(<DirectoryPrimitiveSearch />);

    expect(searchLandmark(html)).toContain('role="combobox"');
  });
});

describe("S51 the clear control says what it clears", () => {
  it("names the control 'Clear search'", () => {
    const html = renderToStaticMarkup(
      <PrimitiveSearchField value="contract" onValueChange={() => {}} />,
    );
    const clear = html.match(/<button\b[^>]*aria-label="Clear search"[^>]*>/u);

    expect(clear?.[0]).toBeDefined();
    expect(clear?.[0]).toContain('type="button"');
    expect(searchLandmark(html)).toContain('aria-label="Clear search"');
  });

  it("offers no clear control while the field holds nothing", () => {
    const html = renderToStaticMarkup(<PrimitiveSearchField value="" onValueChange={() => {}} />);

    expect(html).not.toContain("Clear search");
  });
});

describe("S43 the skills filter is a landmark", () => {
  it("renders the skills search inside a named search landmark", () => {
    const html = renderToStaticMarkup(<SkillDirectorySearch />);

    expect(html).toMatch(/<search\b[^>]*aria-label="Search skills"/u);
    expect(searchLandmark(html)).toContain('placeholder="Search skills"');
  });
});
