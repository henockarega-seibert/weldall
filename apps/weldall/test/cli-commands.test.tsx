import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/cli",
  useRouter: () => ({ push: vi.fn() }),
}));
// The page title lands in the admin chrome through an effect the static renderer never runs, so
// the mock records what the page passes.
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/app/_components/herocrumbs")>()),
  HerocrumbsTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
// The appearance form is a client component with its own query client; this file checks the
// identity, the commands and their copy controls, so the form is a stub here.
vi.mock("../src/app/admin/cli/cli-settings", () => ({
  CliSettings: () => <p>Appearance form</p>,
}));

import CliPage, { cliCommands, cliValues } from "../src/app/admin/cli/page";
import { WELDALL_ISSUER } from "../src/server/oauth/constants";

const html = renderToStaticMarkup(<CliPage />);

/** What a reader sees, with the markup taken away. */
const text = html.replace(/<[^>]+>/g, "");

/**
 * The markup of the block whose group names this label, through the end of its code body. Every
 * value and command renders as one labelled group, so this is the block a reader copies from.
 */
function blockFor(label: string): string {
  const start = html.indexOf(`aria-label="${label}"`);
  expect(start, `no block named ${label}`).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf("</pre>", start));
}

describe("CLI page commands", () => {
  it("prints the two commands that point the CLI here and sign it in", () => {
    expect(text).toContain(`weldall config set-issuer ${WELDALL_ISSUER}`);
    expect(text).toContain("weldall login");
    for (const command of cliCommands) {
      expect(text).toContain(command.value);
      expect(blockFor(command.label)).toMatch(/<button[^>]*aria-label="Copy/);
    }
  });

  it("builds both commands from the issuer this deployment answers on", () => {
    expect(cliCommands).toEqual([
      {
        label: "Point the CLI at this issuer",
        value: `weldall config set-issuer ${WELDALL_ISSUER}`,
      },
      { label: "Sign in", value: "weldall login" },
    ]);
  });
});

describe("CLI page copy controls", () => {
  it("gives each CLI value a copy control that copies the whole value", () => {
    for (const entry of cliValues) {
      const block = blockFor(entry.label);
      // The full value, so the copy button copies what the block shows rather than a truncation.
      expect(block).toContain(entry.value);
      expect(block).toMatch(/<button[^>]*aria-label="Copy code"/);
    }
  });

  it("leaves no copy control unnamed", () => {
    const names = [...html.matchAll(/<button[^>]*aria-label="([^"]*)"/g)].map((match) => match[1]);
    expect(names).toHaveLength(cliValues.length + cliCommands.length);
    for (const name of names) {
      expect(name.trim()).not.toBe("");
    }
  });

  it("states the discovery document as the issuer's own document", () => {
    const discovery = cliValues.find((entry) => entry.label === "Discovery document");
    expect(discovery?.value).toBe(`${WELDALL_ISSUER}/.well-known/oauth-authorization-server`);
  });
});
