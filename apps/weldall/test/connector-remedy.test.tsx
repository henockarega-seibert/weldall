import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ManagedConfiguration } from "../src/app/admin/connectors/configuration-page";

const mocks = vi.hoisted(() => ({ connectors: [] as unknown[] }));

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === "scopes" ? [] : { connectors: mocks.connectors },
    isPending: false,
    isError: false,
  }),
  useMutation: () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      managed: {
        configuration: {
          queryOptions: () => ({ queryKey: ["configuration"] }),
          queryKey: () => [],
        },
        connections: { queryKey: () => [] },
        connection: { queryKey: () => [] },
        deleteConnector: { mutationOptions: () => ({}) },
      },
      scopes: { options: { queryOptions: () => ({ queryKey: ["scopes"] }) } },
    },
  }),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

afterEach(() => {
  mocks.connectors = [];
});

const connector = (id: string, config: Record<string, unknown>, secretConfigured = true) => ({
  id,
  version: 1,
  config: {
    enabled: true,
    envelopeProvider: "LOCAL_ENV",
    requiredScopes: [],
    ...config,
  },
  capabilities: ["http"],
  staticProvisioning: false,
  managed: false,
  secretConfigured,
});

const googleProvider = { clientId: "client", allowedScopes: [], defaultScopes: [] };

/** The remedy the row prints, and the docs section that names the key behind the secret. */
const REMEDY = "No client secret is stored. Add it in Edit connector.";
const REMEDY_LINK = "Set the deployment encryption key";
const REMEDY_HREF = "https://docs.weldall.ai/connectors/#credential-encryption";

/** Text as a reader sees it: tags removed, whitespace collapsed. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** Column labels in header order, so a cell is read under the label it sits under. */
function columnLabels(html: string): string[] {
  return [...html.matchAll(/<th\b([^>]*)>/g)]
    .filter((match) => /scope="col"/.test(match[1] ?? ""))
    .map((match) => /aria-label="([^"]*)"/.exec(match[1] ?? "")?.[1] ?? "");
}

/** The cells of the row whose Connector cell names this connector, keyed by column label. */
function cellsOfRow(html: string, name: string): Map<string, string> {
  const labels = columnLabels(html);
  const cells = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((row) => [...(row[1] ?? "").matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/g)])
    .find((row) => text(row[0]?.[1] ?? "") === name);
  if (!cells) throw new Error(`no row for ${name}`);
  return new Map(cells.map((cell, index) => [labels[index] ?? String(index), cell[1] ?? ""]));
}

describe("a connector row that stores no client secret", () => {
  it("names the missing secret, the step that fills it, and the key behind it", () => {
    mocks.connectors = [
      connector(
        "connector-sandbox",
        {
          key: "google-sandbox",
          name: "Calendar sandbox",
          type: "google",
          enabled: false,
          provider: googleProvider,
        },
        false,
      ),
    ];
    const cells = cellsOfRow(renderToStaticMarkup(<ManagedConfiguration />), "Calendar sandbox");

    // The row is the one the reader sees in Missing, so the remedy sits in that row's state cell.
    expect(text(cells.get("Client secret") ?? "")).toBe("Missing");
    const status = cells.get("Status") ?? "";
    expect(text(status)).toContain(REMEDY);
    expect(text(status)).toContain(REMEDY_LINK);
    expect(status).toContain(`href="${REMEDY_HREF}"`);
  });

  it("says nothing about a secret on a row that stores one or needs none", () => {
    mocks.connectors = [
      connector("connector-stored", {
        key: "workspace",
        name: "Company Google Workspace",
        type: "google",
        provider: googleProvider,
      }),
      connector(
        "connector-registration",
        {
          key: "atlassian-mcp",
          name: "Atlassian MCP",
          type: "atlassian-mcp",
          envelopeProvider: "OPENBAO",
          provider: { allowedScopes: [], defaultScopes: [] },
        },
        false,
      ),
    ];
    const html = renderToStaticMarkup(<ManagedConfiguration />);

    expect(html).not.toContain(REMEDY);
    expect(html).not.toContain(REMEDY_LINK);
  });
});

describe("the grantable unit on the connectors page", () => {
  it("calls it a scope in the table, the intro and the form", () => {
    mocks.connectors = [
      connector("connector-workspace", {
        key: "workspace",
        name: "Company Google Workspace",
        type: "google",
        provider: googleProvider,
      }),
    ];
    const html = renderToStaticMarkup(<ManagedConfiguration />);

    expect(columnLabels(html)).toContain("Scopes it can request");
    expect(text(html)).not.toMatch(/\bpermissions?\b/i);

    // The form is opened from this page and carries the same noun, so the source is read for the
    // retired labels rather than rendering a dialog this test does not open.
    const source = readFileSync(
      new URL("../src/app/admin/connectors/configuration-page.tsx", import.meta.url),
      "utf8",
    );
    expect(source).not.toMatch(
      /Permissions it can request|Allowed permissions|Choose permissions|Allow at least one permission|permission policy/,
    );
  });
});

describe("the connectors page consent copy", () => {
  it("keeps the person-facing explanation the connectors surface shipped with", () => {
    const source = readFileSync(
      new URL("../src/app/connectors/page.tsx", import.meta.url),
      "utf8",
    ).replace(/\s+/g, " ");

    expect(source).toContain("Connecting opens the consent screen of the provider itself");
    expect(source).toContain(
      "It lets Weldall reach that service as you, for the permissions you approve on that screen, until you disconnect.",
    );
    expect(source).toContain(
      "What it creates is a personal connection: it is yours alone, and it does not connect the connector for anyone else.",
    );
  });
});
