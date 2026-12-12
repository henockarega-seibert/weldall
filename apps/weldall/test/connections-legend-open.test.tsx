import type { ReactNode } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionsTable } from "../src/app/admin/connections/connections-table";
import type { ConnectionRow } from "../src/app/admin/connections/connection-view";
import { ManagedConfiguration } from "../src/app/admin/connectors/configuration-page";

const mocks = vi.hoisted(() => ({
  connections: [] as unknown[],
  connectors: [] as unknown[],
  /** The signed-in person; the table attributes a row from this session. */
  viewerId: "user-alice",
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("nuqs", () => ({
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: () => [{ search: "", status: "", connector: "", access: "" }, vi.fn()],
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data:
      queryKey[0] === "configuration"
        ? { connectors: mocks.connectors }
        : queryKey[0] === "scopes"
          ? []
          : mocks.connections,
    isPending: false,
  }),
  useMutation: () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () =>
      mocks.viewerId ? { data: { user: { id: mocks.viewerId } } } : { data: null },
  },
}));
vi.mock("@/trpc/react", () => ({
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
vi.mock("@/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

beforeEach(() => {
  mocks.connections = [];
  mocks.connectors = [];
  mocks.viewerId = "user-alice";
});

/** A personal connection whose provider rejected the credential, owned by the named person. */
function personalConnection(owner: { id: string; name: string; email: string }): ConnectionRow {
  return {
    id: `connection-${owner.id}`,
    accessMode: "OWNER_ONLY",
    enabled: true,
    hasCredential: true,
    readiness: "RECONNECT_REQUIRED",
    key: null,
    useScopes: [],
    capabilities: ["http"],
    ownerId: owner.id,
    connectorId: "connector-1",
    connectorKey: "google-workspace",
    name: "team-calendar",
    accountId: owner.email,
    accountName: owner.email,
    owner: { name: owner.name, email: owner.email },
    connectorEnabled: true,
    status: "RECONNECT_REQUIRED",
    version: 1,
    selectedScopes: ["calendar"],
    grantedScopes: ["calendar"],
    scopeLabels: { calendar: "Read and edit events" },
    requestCount: 1,
    revocationError: null,
    lastUsedAt: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
  };
}

const alice = { id: "user-alice", name: "Alice", email: "alice@example.com" };
const sofia = { id: "user-sofia", name: "Sofia Marchetti", email: "sofia.marchetti@example.com" };

/** One connector that is switched off, so its row has to carry the cause itself. */
const switchedOffConnector = {
  audienceHolders: 3,
  capabilities: ["http"],
  config: {
    enabled: false,
    envelopeProvider: "LOCAL_ENV",
    key: "google-workspace",
    name: "Google Workspace",
    provider: { allowedScopes: ["calendar"], clientId: "client", defaultScopes: [] },
    requiredScopes: [],
    type: "google",
  },
  id: "connector-google",
  managed: false,
  secretConfigured: true,
  staticProvisioning: false,
  version: 1,
};

function connectionsTable(rows: ConnectionRow[]) {
  mocks.connections = rows;
  return renderToStaticMarkup(<ConnectionsTable />);
}

function connectorsTable() {
  mocks.connectors = [switchedOffConnector];
  return renderToStaticMarkup(<ManagedConfiguration />);
}

/** The one disclosure a page prints, as markup. */
function legendTag(html: string): string {
  return html.match(/<details\b[^>]*>/)?.[0] ?? "";
}

/** Whether the legend renders open, which is what a reader sees without clicking. */
function legendIsOpen(html: string): boolean {
  return /\bopen\b/.test(legendTag(html));
}

/** Every column a table announces, in render order. */
function headers(html: string): string[] {
  return [...html.matchAll(/<th\b[^>]*aria-label="([^"]*)"/g)].map((match) => match[1] ?? "");
}

/** The text of the named column in the row that prints the row name. */
function cellText(html: string, rowName: string, column: string): string {
  const index = headers(html).indexOf(column);
  if (index < 0) throw new Error(`The table announces no ${column} column.`);
  const row = html
    .split("<tr")
    .slice(1)
    .find((part) => part.includes(rowName));
  if (!row) throw new Error(`No table row names ${rowName}.`);
  const cells = [...row.matchAll(/<t[dh]\b[\s\S]*?<\/t[dh]>/g)].map((match) => textOf(match[0]));
  return cells[index] ?? "";
}

/** The one button whose own text is exactly "Reconnect", so a badge cannot match it. */
function reconnectAction(html: string): string | undefined {
  return [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].find(
    (match) => textOf(match[1] ?? "") === "Reconnect",
  )?.[0];
}

/** Text as a reader sees it: tags removed, entities decoded, whitespace collapsed. */
function textOf(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

describe("the reconnect action follows ownership", () => {
  it("offers no reconnect action on a personal row the reader does not own", () => {
    const html = connectionsTable([personalConnection(sofia)]);

    expect(reconnectAction(html)).toBeUndefined();
  });

  it("names the person who can reconnect a row the reader does not own", () => {
    // The control is gone, so the row says who holds it instead of leaving the reader to guess.
    const status = cellText(
      connectionsTable([personalConnection(sofia)]),
      "team-calendar",
      "Status",
    );

    expect(status).toContain("Reconnect required");
    expect(status).toContain("Only Sofia Marchetti can reconnect this connection.");
  });

  it("still offers the action on the row the reader owns", () => {
    const html = connectionsTable([personalConnection(alice)]);

    expect(reconnectAction(html)).toBeDefined();
    expect(textOf(html)).not.toContain("can reconnect this connection.");
  });

  it("offers no reconnect action on a shared row, whose credential an administrator rotates", () => {
    // findOwnedConnection only ever resolves a personal connection of the caller's own, so the
    // action on a shared row could only answer "Connection not found".
    const shared: ConnectionRow = {
      ...personalConnection(sofia),
      id: "connection-shared",
      accessMode: "SCOPED",
      key: "production-bot",
      name: "Production bot",
      useScopes: ["jira:shared"],
    };

    expect(reconnectAction(connectionsTable([shared]))).toBeUndefined();
  });
});

describe("the column legend opens where the table depends on it", () => {
  it("opens on the table whose row prints a status the legend explains", () => {
    const html = connectionsTable([personalConnection(sofia)]);

    expect(legendIsOpen(html)).toBe(true);
    // The rejection sentence the closed disclosure used to hide is in the page text.
    expect(textOf(html)).toContain(
      "The provider rejected the credential, so the owner has to connect again.",
    );
  });

  it("stays closed when every row reads Enabled", () => {
    const html = connectionsTable([{ ...personalConnection(alice), status: "READY" }]);

    expect(legendIsOpen(html)).toBe(false);
  });

  it("keeps the same closed disclosure on the connectors table, whose rows carry their cause", () => {
    const html = connectorsTable();

    expect(legendIsOpen(html)).toBe(false);
    expect(cellText(html, "Google Workspace", "Status")).toContain(
      "Switched off by an administrator.",
    );
  });
});

describe("one shared legend implementation", () => {
  it("draws both tables' legends from the component the connections table exports", () => {
    const connections = legendTag(
      connectionsTable([{ ...personalConnection(alice), status: "READY" }]),
    );
    const connectors = legendTag(connectorsTable());

    // Same element, same class, same closed shape: the connectors page passes nothing extra.
    expect(connections).toBe('<details class="admin-explainer-disclosure">');
    expect(connectors).toBe(connections);
  });

  it("leaves the connectors page no disclosure of its own to drift", () => {
    const source = readFileSync("src/app/admin/connectors/configuration-page.tsx", "utf8");

    expect(source).toContain("ColumnLegend");
    expect(source).not.toContain("<details");
  });
});
