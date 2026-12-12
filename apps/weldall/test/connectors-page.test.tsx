import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn(),
  isAdminEmail: vi.fn(),
  listConnectors: vi.fn(),
  pathname: { current: "/skills" },
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  usePathname: () => mocks.pathname.current,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/admin/service", () => ({ isAdminEmail: mocks.isAdminEmail }));
vi.mock("@/server/connectors/configuration", () => ({
  listManagedConnectorConfiguration: mocks.listConnectors,
}));

// The real PublicPage resolves its own session, so the test renders the shell it wraps the page in.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => (
    <div className="public-page">
      <header className="directory-header" />
      <main className="public-page-main">{children}</main>
    </div>
  ),
}));

import ConnectorsPage, { ConnectorsNotice, metadata } from "../src/app/connectors/page";
import { DirectoryHeader } from "../src/app/_components/directory-header";

const viewer = "sam@example.com";
const administrator = "admin@example.com";

const google = "https://www.googleapis.com/auth/";
const calendarScopes = [`${google}calendar.events`, `${google}calendar.readonly`];
const mailScopes = [`${google}gmail.readonly`, "weldall:custom-scope"];

/** Two connectors: one enabled with a known permission pair, one disabled with an unknown id. */
const connectorList = [
  {
    key: "calendar",
    name: "Calendar sandbox",
    type: "google",
    enabled: true,
    requiredScopes: [],
    provider: { allowedScopes: calendarScopes },
  },
  {
    key: "mail",
    name: "Mail sandbox",
    type: "google",
    enabled: false,
    requiredScopes: [],
    provider: { allowedScopes: mailScopes },
  },
];

/** The words the admin table prints for those permission ids; the public rows must reuse them. */
const calendarLabels = ["Read and edit events", "View calendars"];
const mailLabels = ["Read your mail", "weldall:custom-scope"];

const commands = [
  "weldall connectors",
  "weldall connections connect <connector-key> --name <connection-name>",
];

async function render() {
  return renderToStaticMarkup(await ConnectorsPage());
}

/** Reads the definition of a term from the rendered definition list. */
function definitionOf(html: string, term: string): string {
  const match = new RegExp(`<dt[^>]*>${term}</dt><dd[^>]*>(.*?)</dd>`).exec(html);
  if (!match) throw new Error(`no definition for ${term}`);
  return match[1];
}

/** Every code element that offers itself for selection, decoded back to the text it copies. */
function copyableCommands(html: string): string[] {
  const blocks = html.match(/<code[^>]*select-all[^>]*>[^<]*<\/code>/g) ?? [];
  return blocks.map((block) =>
    block
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&"),
  );
}

/** The rendered rows, one per connector, so a row's words can be read on their own. */
function rowsOf(html: string): string[] {
  return html.match(/<li[^>]*>.*?<\/li>/g) ?? [];
}

/** The visible text of a row, with the tags stripped and entities decoded. */
function textOf(row: string): string {
  return row
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

beforeEach(() => {
  mocks.getSession.mockReset().mockResolvedValue({ user: { email: viewer } });
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.isAdminEmail.mockReset().mockResolvedValue(false);
  mocks.listConnectors.mockReset().mockResolvedValue({
    connectors: connectorList.map((connector) => ({ config: connector })),
  });
  mocks.pathname.current = "/skills";
});

describe("/connectors explanation page", () => {
  it("renders inside the directory shell", async () => {
    const html = await render();
    const main = html.indexOf('class="public-page-main"');

    expect(html).toContain('class="public-page"');
    expect(html).toContain('class="directory-header"');
    expect(main).toBeGreaterThan(-1);
    expect(html.indexOf("Connectors")).toBeGreaterThan(main);
  });

  it("defines connector and connection in one sentence each", async () => {
    const html = await render();
    const connector = definitionOf(html, "Connector");
    const connection = definitionOf(html, "Connection");

    expect(connector).toContain("A connector is one provider integration: one service");
    expect(connection).toContain("A connection is one stored credential");
    expect(connector.match(/\./g)).toHaveLength(1);
    expect(connection.match(/\./g)).toHaveLength(1);
  });

  it("offers each CLI command as its own copyable line", async () => {
    const html = await render();

    expect(copyableCommands(html)).toEqual(commands);
  });

  it("asks the reader to list connectors, not to connect one", async () => {
    const html = await render();

    expect(html).toContain("List the connectors available to you");
    expect(html).not.toContain("connectors you can connect to");
  });

  it("sets the tab title", () => {
    expect(metadata.title).toBe("Connectors");
  });

  it("names each row's permissions in the words the admin table uses", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);
    const html = await render();
    const rows = rowsOf(html);

    expect(textOf(rows[0])).toContain("Calendar sandbox");
    for (const label of calendarLabels) expect(textOf(rows[0])).toContain(label);
    for (const id of calendarScopes) expect(textOf(rows[0])).not.toContain(id);

    expect(textOf(rows[1])).toContain("Mail sandbox");
    for (const label of mailLabels) expect(textOf(rows[1])).toContain(label);
  });

  it("shows permissions to a reader who cannot administer", async () => {
    const html = await render();
    const rows = rowsOf(html);

    expect(rows).toHaveLength(1);
    expect(textOf(rows[0])).toContain("Calendar sandbox");
    for (const label of calendarLabels) expect(textOf(rows[0])).toContain(label);
    expect(html).not.toContain("Disabled");
  });

  it("states an empty permission set instead of an empty row", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);
    mocks.listConnectors.mockResolvedValue({
      connectors: [{ config: { ...connectorList[0], provider: { allowedScopes: [] } } }],
    });
    const html = await render();

    expect(textOf(rowsOf(html)[0])).toContain("None allowed");
  });

  it("states who can use a connector and where the CLI is explained", async () => {
    const reader = await render();
    mocks.isAdminEmail.mockResolvedValue(true);
    const admin = await render();

    for (const html of [reader, admin]) {
      expect(html).toContain("Everyone signed in here can use a connector");
      expect(html).toContain(
        "requires permissions is available only to people holding all of them",
      );
      expect(html).toContain("a connection you create is yours alone");
      expect(html).toContain('href="/install.md"');
      expect(html).toContain("CLI install guide");
    }
  });

  it("shows an administrator the connector list and its enable state", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);
    const html = await render();
    const rows = rowsOf(html);

    expect(mocks.listConnectors).toHaveBeenCalledOnce();
    expect(html).toContain("Connector list");
    expect(html).toContain("1 of 2 connectors enabled");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("Calendar sandbox");
    expect(rows[0]).toContain("Enabled");
    expect(rows[1]).toContain("Mail sandbox");
    expect(rows[1]).toContain("Not configured");
    expect(html).not.toContain("Ask an administrator");
  });

  it("links an administrator to the administration page", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);
    const html = await render();

    expect(mocks.isAdminEmail).toHaveBeenCalledWith(viewer);
    expect(html).toContain('href="/admin/connectors"');
  });

  it("states an empty connector list instead of an empty list", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);
    mocks.listConnectors.mockResolvedValue({ connectors: [] });
    const html = await render();

    expect(html).toContain("No connector is available yet");
    expect(html).toContain('href="/admin/connectors"');
  });

  it("keeps the administration link and the enable state from everyone else", async () => {
    const html = await render();

    expect(mocks.isAdminEmail).toHaveBeenCalledWith(viewer);
    expect(html).not.toContain("/admin/connectors");
    expect(html).not.toContain("connectors enabled");
    expect(html).toContain("Ask an administrator");
  });

  it("reads the list for every reader, because the permissions are the point of the page", async () => {
    const html = await render();

    expect(mocks.listConnectors).toHaveBeenCalledOnce();
    expect(html).toContain("Connector list");
    expect(html).toContain("Calendar sandbox");
  });

  it("reads the session server-side and names no administrator", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);
    const html = await render();

    expect(mocks.getSession).toHaveBeenCalledOnce();
    expect(html).not.toContain(administrator);
    expect(html).not.toContain(viewer);
  });

  it("redirects a signed-out visitor to the login page", async () => {
    mocks.getSession.mockResolvedValue(null);

    await expect(ConnectorsPage()).rejects.toThrow("redirect");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
    expect(mocks.isAdminEmail).not.toHaveBeenCalled();
  });

  it("takes no page props, so no query parameter or route segment reaches the copy", () => {
    expect(ConnectorsPage).toHaveLength(0);
    expect(ConnectorsNotice).toHaveLength(1);
  });

  it("leaves the /connectors/[key] proxy route alone", () => {
    const route = new URL("../src/app/connectors/[key]/route.ts", import.meta.url);

    expect(readFileSync(route, "utf8")).toContain("handle as GET");
    expect(existsSync(new URL("../src/app/connectors/[key]/page.tsx", import.meta.url))).toBe(
      false,
    );
  });
});

describe("connectors navigation entry", () => {
  const renderHeader = (children: React.ReactNode) =>
    renderToStaticMarkup(
      <DirectoryHeader logoUrls={{ light: "", dark: "" }}>{children}</DirectoryHeader>,
    );

  it("links to /connectors for a reader and for an administrator alike", () => {
    expect(renderHeader(<span>reader</span>)).toContain('href="/connectors"');
    expect(renderHeader(<span>administrator</span>)).toContain('href="/connectors"');
  });

  it("names the entry Connectors and marks it current on the page it opens", () => {
    const elsewhere = renderHeader(null);
    expect(elsewhere).toContain('aria-label="Connectors"');
    expect(elsewhere).not.toContain('aria-current="page"');

    mocks.pathname.current = "/connectors";
    expect(renderHeader(null)).toContain('aria-current="page"');
  });
});
