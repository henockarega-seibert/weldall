import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The page sets its title through the admin chrome, whose override lands in an
// effect the static renderer never runs; the mock records what the page passes.
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/app/_components/herocrumbs")>()),
  HerocrumbsTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

// The appearance form is a client page with its own query client; this file
// checks the page that frames it.
vi.mock("../src/app/admin/cli/cli-settings", () => ({
  CliSettings: () => <p>Appearance form</p>,
}));

// The real shell resolves its own session and logos, which the install page's
// test render has no deployment secrets for.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => (
    <div className="public-page">
      <main className="public-page-main">{children}</main>
    </div>
  ),
}));

import CliPage, { metadata as cliMetadata } from "../src/app/admin/cli/page";
import InstallPage, {
  metadata as installMetadata,
  npmCommands,
  standaloneCommands,
} from "../src/app/install/page";
import { GET } from "../src/app/install.md/route";
import { WELDALL_CLIENT_ID, WELDALL_ISSUER } from "../src/server/oauth/constants";

const discoveryUrl = `${WELDALL_ISSUER}/.well-known/oauth-authorization-server`;

describe("CLI appearance page", () => {
  it("is named for the appearance it edits, not for the CLI", () => {
    expect(cliMetadata.title).toBe("CLI appearance");
    expect(renderToStaticMarkup(<CliPage />)).toContain("<h1>CLI appearance</h1>");
  });

  it("links to the install guide as a rendered page", () => {
    const html = renderToStaticMarkup(<CliPage />);
    expect(html).toContain('href="/install"');
    expect(html).toContain("CLI install guide");
    expect(html).not.toContain("/install.md");
  });

  it("states the identity a client presents", () => {
    const html = renderToStaticMarkup(<CliPage />);
    expect(html).toContain("What a client needs");
    expect(html).toContain("Issuer");
    expect(html).toContain(WELDALL_ISSUER);
    expect(html).toContain("Discovery document");
    expect(html).toContain(discoveryUrl);
    expect(html).toContain("Client id");
    expect(html).toContain(WELDALL_CLIENT_ID);
  });

  it("relates the per-resource client ids to the CLI client", () => {
    const html = renderToStaticMarkup(<CliPage />);
    expect(html).toContain("The CLI signs in with");
    expect(html).toContain("weldall-cli-at-&lt;resource&gt;");
    expect(html).toContain(
      "id, registered at the authorization server of that resource as its downstream client ID, so the two are not interchangeable.",
    );
  });
});

describe("install page", () => {
  it("renders the install and login steps as a page", () => {
    expect(installMetadata.title).toBe("Install the CLI");
    const html = renderToStaticMarkup(<InstallPage />);
    expect(html).toContain("Install the Weldall CLI");
    expect(html).toContain(`weldall config set-issuer ${WELDALL_ISSUER}`);
    expect(html).toContain("weldall login");
  });

  it("serves the same commands as the agent-readable markdown", async () => {
    const guide = await GET().text();
    for (const command of [...npmCommands, ...standaloneCommands]) {
      expect(guide).toContain(command);
    }
  });
});
