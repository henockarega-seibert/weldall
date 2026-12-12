import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectionsTable } from "../src/app/admin/connections/connections-table";
import { SharedConnectionForm } from "../src/app/admin/connections/shared-connection-form";
import type { ConnectionRow } from "../src/app/admin/connections/connection-view";
import { ConnectorsNotice } from "../src/app/connectors/page";

const mocks = vi.hoisted(() => ({ connections: [] as unknown[] }));

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof React>();
  return { ...react, useState: vi.fn(react.useState) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("nuqs", () => ({
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: () => [{ search: "", status: "", connector: "", access: "" }, vi.fn()],
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data:
      queryKey[0] === "configuration"
        ? { connectors: [] }
        : queryKey[0] === "connections"
          ? mocks.connections
          : [],
    isPending: false,
  }),
  useMutation: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      managed: {
        configuration: { queryOptions: () => ({ queryKey: ["configuration"] }) },
        connections: { queryOptions: () => ({ queryKey: ["connections"] }) },
        createSharedConnection: { mutationOptions: vi.fn() },
        updateSharedAccess: { mutationOptions: vi.fn() },
        rotateSharedCredential: { mutationOptions: vi.fn() },
        setSharedConnectionEnabled: { mutationOptions: vi.fn() },
      },
      scopes: { options: { queryOptions: () => ({ queryKey: ["scopes"] }) } },
    },
  }),
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
// /connectors resolves its own session and connector list, so its shell and lookups are stubbed.
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: vi.fn() } } }));
vi.mock("@/server/admin/service", () => ({ isAdminEmail: vi.fn() }));
vi.mock("@/server/connectors/configuration", () => ({
  listManagedConnectorConfiguration: vi.fn(),
}));
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

afterEach(() => {
  vi.clearAllMocks();
  mocks.connections = [];
});

describe("shared connection form", () => {
  it("distinguishes the identifier from the token without permission or organization checkboxes", () => {
    const html = renderToStaticMarkup(<SharedConnectionForm />);
    expect(html).toContain("Connection identifier (not the API token)");
    expect(html).toContain("Atlassian API token (secret)");
    expect(html).toContain("Display name");
    expect(html).not.toContain("Service-account label");
    expect(html).toContain('type="password"');
    expect(html).toContain("This is not a secret.");
    expect(html).toContain("Weldall use scopes control who can use this connection");
    expect(html).not.toContain("Configured Atlassian permissions");
    expect(html).not.toContain("API-token authentication is enabled in my Atlassian organization");
  });

  it.each(["READY", "DISABLED", "RECONNECT_REQUIRED"] as const)(
    "offers activation only for the appropriate state: %s",
    (status) => {
      const connection: ConnectionRow = {
        id: "shared",
        accessMode: "SCOPED",
        key: "bot",
        useScopes: ["jira:shared"],
        capabilities: ["mcp"],
        ownerId: "owner",
        connectorId: "connector",
        connectorKey: "atlassian",
        name: "Bot",
        accountId: "bot",
        accountName: "Bot",
        owner: { name: "Alice", email: "alice@example.com" },
        connectorEnabled: true,
        status: status === "DISABLED" ? "READY" : status,
        enabled: status !== "DISABLED",
        hasCredential: true,
        readiness: status,
        version: 3,
        selectedScopes: [],
        grantedScopes: [],
        scopeLabels: {},
        requestCount: 0,
        revocationError: null,
        lastUsedAt: null,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      };
      const html = renderToStaticMarkup(<SharedConnectionForm connection={connection} />);
      const label = status === "DISABLED" ? "Enable connection" : "Disable connection";
      const button = [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].find((match) =>
        match[0].includes(label),
      )?.[0];
      expect(button).toBeDefined();
      expect(button!.includes("disabled=")).toBe(false);
      expect(html).not.toContain(
        status === "DISABLED" ? "Disable connection" : "Enable connection",
      );
    },
  );

  it("replaces the table and filters with the creation view and a way back", () => {
    vi.mocked(React.useState).mockReturnValueOnce([true, vi.fn()]);
    const html = renderToStaticMarkup(<ConnectionsTable />);
    expect(html).toContain("Create shared connection");
    expect(html).toContain("Back to connections");
    expect(html).not.toContain("User connections table");
    expect(html).not.toContain("Connection filters");
    expect(html).not.toContain("Find connections");
    expect(html).not.toContain("connections shown");
  });

  it.each(["SCOPED", "OWNER_ONLY"])(
    "shows a separate account label only for personal connections: %s",
    (accessMode) => {
      mocks.connections = [
        {
          id: "connection-1",
          name: "Team connection",
          accountName: "provider-account-label",
          accessMode,
          key: accessMode === "SCOPED" ? "team-bot" : null,
          owner: { name: "Alice", email: "alice@example.com" },
          connectorKey: "workspace",
          status: "READY",
          connectorEnabled: true,
          lastUsedAt: null,
        },
      ];
      const html = renderToStaticMarkup(<ConnectionsTable />);
      expect(html).toContain("Team connection");
      expect(html.includes("provider-account-label")).toBe(accessMode === "OWNER_ONLY");
      const cells = [...html.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((match) => match[1]!);
      const type = accessMode === "SCOPED" ? "Shared" : "Personal";
      const detail = accessMode === "SCOPED" ? "team-bot" : "provider-account-label";
      expect(cells[0]).toContain('class="flex w-max gap-2 whitespace-nowrap"');
      expect(cells[0]).toContain(
        `<span>Team connection</span><span class="text-secondary">${detail}</span>`,
      );
      expect(cells[0]).not.toContain(type);
      expect(cells[0]).not.toMatch(/text-xs|font-medium|<code/);
      expect(cells[1]).toContain(type);
      expect(cells[1].includes(type)).toBe(true);
    },
  );

  it("keeps the table and filters in the normal overview", () => {
    const html = renderToStaticMarkup(<ConnectionsTable />);
    expect(html).toContain("User connections table");
    expect(html).toContain("Connection filters");
    expect(html).toContain("Add shared connection");
    expect(html).not.toContain("Create shared connection");
  });
});

/** A stored credential row; the fields a shared and a personal row do not share are overridden. */
const storedConnection: ConnectionRow = {
  id: "connection-1",
  accessMode: "SCOPED",
  key: "production-bot",
  useScopes: ["jira:shared"],
  capabilities: ["mcp"],
  ownerId: "owner-1",
  connectorId: "connector-1",
  connectorKey: "atlassian",
  name: "Production bot",
  accountId: "provider-account",
  accountName: "bot@example.com",
  owner: { name: "Alice", email: "alice@example.com" },
  connectorEnabled: true,
  status: "READY",
  enabled: true,
  hasCredential: true,
  readiness: "READY",
  version: 1,
  selectedScopes: [],
  grantedScopes: [],
  scopeLabels: {},
  requestCount: 0,
  revocationError: null,
  lastUsedAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

/** Text as a reader sees it: tags removed, entities decoded, whitespace collapsed. */
function readableText(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** Column labels in rendered order, so a column is read by name rather than by position. */
function headersOf(html: string): string[] {
  return [...html.matchAll(/<th\b[\s\S]*?<\/th>/g)].map((match) => readableText(match[0]));
}

/** The rendered data rows, each a list of cell fragments in column order. */
function rowsOf(html: string): string[][] {
  const cells = [...html.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((match) => match[1]!);
  const width = headersOf(html).length;
  const rows: string[][] = [];
  for (let index = 0; index < cells.length; index += width)
    rows.push(cells.slice(index, index + width));
  return rows;
}

describe("shared connection definition and rows", () => {
  it("names weldall:mcp as the granting scope set in the shared definition", () => {
    const text = readableText(renderToStaticMarkup(<ConnectionsTable />));

    expect(text).toContain("Shared: an administrator creates it with a stable identifier");
    expect(text).toContain("anyone holding all of its Weldall use scopes can use it.");
    expect(text).toContain("weldall:mcp plus those use scopes");
  });

  it("states the gating scope set on a shared row instead of leaving it to the legend", () => {
    mocks.connections = [
      storedConnection,
      {
        ...storedConnection,
        id: "connection-2",
        accessMode: "OWNER_ONLY",
        key: null,
        useScopes: [],
        name: "Personal calendar",
      },
    ];
    const html = renderToStaticMarkup(<ConnectionsTable />);
    const column = headersOf(html).findIndex((header) => header.includes("Type"));
    const rows = rowsOf(html);
    const shared = rows.find((row) => row[0]!.includes("Production bot"))!;
    const personal = rows.find((row) => row[0]!.includes("Personal calendar"))!;

    expect(column).toBeGreaterThan(-1);
    expect(readableText(shared[column]!)).toContain("weldall:mcp, jira:shared");
    expect(readableText(personal[column]!)).toContain("Only Alice can use it.");
    expect(readableText(personal[column]!)).not.toContain("weldall:mcp");
  });

  it("names the scope set on /connectors without listing who holds it", () => {
    const text = readableText(
      renderToStaticMarkup(<ConnectorsNotice isAdmin={false} connectors={[]} />),
    );

    expect(text).toContain("weldall:mcp together with all of its Weldall use scopes");
    expect(text).not.toMatch(/holder|assigned to|held by|people with|who has/i);
  });
});
