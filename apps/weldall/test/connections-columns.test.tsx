import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  connectorAndConnection,
  ConnectionsTable,
} from "../src/app/admin/connections/connections-table";
import type { ConnectionRow } from "../src/app/admin/connections/connection-view";
import { ManagedConfiguration } from "../src/app/admin/connectors/configuration-page";

const mocks = vi.hoisted(() => ({
  connections: [] as unknown[],
  connectors: [] as unknown[],
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("nuqs", () => ({
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: () => [{ search: "", status: "", connector: "", access: "" }, vi.fn()],
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === "configuration" ? { connectors: mocks.connectors } : mocks.connections,
    isPending: false,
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
        connections: { queryOptions: () => ({ queryKey: ["connections"] }), queryKey: () => [] },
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
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const connection: ConnectionRow = {
  id: "connection-1",
  accessMode: "OWNER_ONLY",
  enabled: true,
  hasCredential: true,
  readiness: "READY",
  key: null,
  useScopes: [],
  capabilities: ["http"],
  ownerId: "owner-1",
  connectorId: "connector-1",
  connectorKey: "workspace",
  name: "Work calendar",
  accountId: "provider-account",
  accountName: "account@example.com",
  owner: { name: "Alice", email: "alice@example.com" },
  connectorEnabled: true,
  status: "READY",
  version: 1,
  selectedScopes: ["identity"],
  grantedScopes: ["identity"],
  scopeLabels: { identity: "Identify your account" },
  requestCount: 1,
  revocationError: null,
  lastUsedAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
};

const connector = {
  audienceHolders: 3,
  capabilities: ["http"],
  config: {
    enabled: true,
    envelopeProvider: "LOCAL_ENV",
    key: "workspace",
    name: "Google Workspace",
    provider: { allowedScopes: ["identity"], clientId: "client", defaultScopes: [] },
    requiredScopes: [],
    type: "google",
  },
  id: "connector-google",
  managed: false,
  secretConfigured: true,
  staticProvisioning: false,
  version: 1,
};

const sharedConnection: ConnectionRow = {
  ...connection,
  id: "connection-2",
  accessMode: "SCOPED",
  key: "production-bot",
  name: "Production bot",
  useScopes: ["jira:shared"],
};

function connectionsTable() {
  mocks.connections = [connection];
  return renderToStaticMarkup(<ConnectionsTable />);
}

function connectorsTable() {
  mocks.connectors = [connector];
  return renderToStaticMarkup(<ManagedConfiguration />);
}

const pages = [
  ["/admin/connections", connectionsTable],
  ["/admin/connectors", connectorsTable],
] as const;

/** The one legend a page prints, as a reader sees it. */
function legendText(html: string): string {
  return textOf(html.match(/<details\b[\s\S]*?<\/details>/)?.[0] ?? "");
}

/** The line a reader sees without opening the legend. */
function summaryText(html: string): string {
  return textOf(html.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/)?.[1] ?? "");
}

/** Every column a table announces, in render order. */
function headers(html: string): string[] {
  return [...html.matchAll(/<th\b[^>]*aria-label="([^"]*)"/g)].map((match) => match[1] ?? "");
}

/** The text of one cell, found by the column name the table announces and the row that names it. */
function cellText(html: string, rowText: string, column: string): string {
  const index = headers(html).indexOf(column);
  if (index < 0) throw new Error(`The table announces no ${column} column.`);
  const row = html
    .split("<tr")
    .slice(1)
    .find((part) => part.includes(rowText));
  if (!row) throw new Error(`No table row names ${rowText}.`);
  const cells = [...row.matchAll(/<t[dh]\b[\s\S]*?<\/t[dh]>/g)].map((match) => textOf(match[0]));
  return cells[index] ?? "";
}

/** Text as a reader sees it: tags removed, entities decoded, whitespace collapsed. */
function textOf(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

describe("the connections table's columns", () => {
  it("announces the seven columns a row needs and none of the three it folded away", () => {
    expect(headers(connectionsTable())).toEqual([
      "Connection",
      "Type",
      "Requested scopes",
      "Granted scopes",
      "Connector",
      "Status",
      "Last used",
    ]);
  });

  it("keeps the owner and the audience in a personal row's Type cell", () => {
    // The Owner and Audience columns said the same thing as the Type cell for a personal row, so
    // the one cell now carries all three facts instead of three columns repeating each other.
    const type = cellText(connectionsTable(), "Work calendar", "Type");

    expect(type).toContain("Personal");
    expect(type).toContain("Only Alice can use it.");
    // A personal connection grants no shared use, so the cell names no scope set.
    expect(type).not.toContain("weldall:mcp");
  });

  it("keeps the audience, the owner and the gating scope set in a shared row's Type cell", () => {
    mocks.connections = [sharedConnection];
    const type = cellText(renderToStaticMarkup(<ConnectionsTable />), "Production bot", "Type");

    expect(type).toContain("Shared");
    expect(type).toContain("Anyone holding jira:shared can use it.");
    expect(type).toContain("Owner: Alice");
    expect(type).toContain("weldall:mcp, jira:shared");
  });

  it("states the merge in the legend instead of naming columns that are gone", () => {
    const legend = legendText(connectionsTable());

    expect(legend).toContain("Type names who may use the connection and who is responsible");
    expect(legend).not.toContain("Use scopes cell");
    expect(legend).not.toContain("Audience cell");
  });
});

describe("the admin table column legend", () => {
  it.each(pages)("prints the same heading, in the same place above the table, on %s", (_, page) => {
    const html = page();
    const detailsAt = html.indexOf("<details");

    expect(detailsAt).toBeGreaterThan(-1);
    expect(detailsAt).toBeLessThan(html.indexOf("<table"));
    expect(summaryText(html).startsWith("What the columns mean")).toBe(true);
  });

  it.each(pages)("names every column the %s table prints", (_, page) => {
    const html = page();
    const columns = headers(html);
    const legend = legendText(html);

    expect(columns.length).toBeGreaterThan(0);
    for (const column of columns) expect(legend).toContain(`${column} names`);
  });
});

describe("the two words the pages share", () => {
  it("defines connector and connection in one string that names both", () => {
    expect(connectorAndConnection).toContain("A connector is one provider integration");
    expect(connectorAndConnection).toContain("a connection is one stored credential");
  });

  it.each(pages)("prints that one definition exactly once on %s", (_, page) => {
    expect(textOf(page()).split(connectorAndConnection)).toHaveLength(2);
  });

  it("defines them on the page the navigation reaches first, in the line a reader sees", () => {
    // The navigation lists Connectors before Connections, so that page carries the definition
    // outside the disclosure and the connections page repeats the same string inside its legend.
    expect(summaryText(connectorsTable())).toContain(connectorAndConnection);
  });
});
