import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  connectionStatuses,
  type ConnectionRow,
} from "../src/app/admin/connections/connection-view";
import { ConnectionsTable } from "../src/app/admin/connections/connections-table";
import { FixtureBadge, FIXTURE_DEFINITION, FIXTURE_LABEL } from "../src/app/admin/fixture-badge";
import { LoginProvidersPage } from "../src/app/admin/login-providers/providers-page";
import { MachinesTable } from "../src/app/admin/machines/machines-table";
import { StatusBadge, statusBadge } from "../src/app/admin/status-badge";
import { StatusBadge as SurfaceStatusBadge } from "../src/app/_components/status-badge";

const mocks = vi.hoisted(() => ({
  machines: [] as unknown[],
  connections: [] as unknown[],
  providers: [] as unknown[],
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("nuqs", () => ({
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: () => [{ search: "", status: "", connector: "", access: "" }, vi.fn()],
}));
// Each table asks for its own query, so the key is what tells the three fixtures apart.
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey?: unknown[] }) => {
    const key = (options.queryKey ?? []).join(":");
    const data =
      key === "machines"
        ? mocks.machines
        : key === "connections"
          ? mocks.connections
          : key === "admin:login-providers"
            ? mocks.providers
            : [];
    return { data, isPending: false, error: null };
  },
  useMutation: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      machineClients: { list: { queryOptions: () => ({ queryKey: ["machines"] }) } },
      managed: {
        connections: { queryOptions: () => ({ queryKey: ["connections"] }) },
        configuration: { queryOptions: () => ({ queryKey: ["configuration"] }) },
      },
      scopes: { options: { queryOptions: () => ({ queryKey: ["scopes"] }) } },
    },
  }),
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.machines = [];
  mocks.connections = [];
  mocks.providers = [];
});

describe("one status word per condition", () => {
  it("prints Missing for a row with no usable credential in all three tables", () => {
    mocks.machines = [
      machine({
        id: "machine-nokey",
        clientId: "no-usable-key",
        name: "No usable key",
        // A revoked key stays listed, so the row has to read the revocation to know it is unusable.
        keys: [{ ...activeKey, revokedAt: "2026-01-03T00:00:00.000Z" }],
      }),
    ];
    mocks.connections = [connection({ hasCredential: false, name: "Personal calendar" })];
    mocks.providers = [provider({ enabled: false, hasClientSecret: false, name: "Mail" })];

    const machines = renderToStaticMarkup(<MachinesTable />);
    const connections = renderToStaticMarkup(<ConnectionsTable />);
    const providers = renderToStaticMarkup(<LoginProvidersPage />);

    const words = [
      firstWord(cellOf(machines, "No usable key", "Status")),
      firstWord(cellOf(connections, "Personal calendar", "Status")),
      firstWord(cellOf(providers, "Mail", "Credential")),
    ];
    expect(words).toEqual(["Missing", "Missing", "Missing"]);
    // The badge carries the state in its glyph too, so colour is never the only carrier.
    expect(rowOf(machines, "No usable key")).toContain('data-shape="alert"');
  });

  it("prints Disabled for a row switched off in all three tables", () => {
    mocks.machines = [
      machine({ id: "machine-off", clientId: "retired", name: "Retired runner", enabled: false }),
    ];
    mocks.connections = [connection({ enabled: false, name: "Retired connection" })];
    mocks.providers = [provider({ enabled: false, name: "Retired provider" })];

    const machines = renderToStaticMarkup(<MachinesTable />);
    const connections = renderToStaticMarkup(<ConnectionsTable />);
    const providers = renderToStaticMarkup(<LoginProvidersPage />);

    const words = [
      firstWord(cellOf(machines, "Retired runner", "Status")),
      firstWord(cellOf(connections, "Retired connection", "Status")),
      firstWord(cellOf(providers, "Retired provider", "Status")),
    ];
    expect(words).toEqual(["Disabled", "Disabled", "Disabled"]);
  });

  it("prints Enabled for a working row in all three tables", () => {
    mocks.machines = [machine({ id: "machine-on", clientId: "runner", name: "Build runner" })];
    mocks.connections = [connection({ name: "Production bot" })];
    mocks.providers = [provider({ name: "Company" })];

    const machines = renderToStaticMarkup(<MachinesTable />);
    const connections = renderToStaticMarkup(<ConnectionsTable />);
    const providers = renderToStaticMarkup(<LoginProvidersPage />);

    const words = [
      firstWord(cellOf(machines, "Build runner", "Status")),
      firstWord(cellOf(connections, "Production bot", "Status")),
      firstWord(cellOf(providers, "Company", "Status")),
    ];
    expect(words).toEqual(["Enabled", "Enabled", "Enabled"]);
  });

  it("keeps a provider state in its own word rather than folding it into on or off", () => {
    mocks.connections = [
      connection({ name: "Renewing bot", status: "REFRESHING" }),
      connection({ name: "Reconnect bot", status: "RECONNECT_REQUIRED" }),
      connection({ name: "Pending bot", status: "REVOCATION_PENDING" }),
    ];
    const html = renderToStaticMarkup(<ConnectionsTable />);

    expect(firstWord(cellOf(html, "Renewing bot", "Status"))).toBe("Refreshing");
    expect(firstWord(cellOf(html, "Reconnect bot", "Status"))).toBe("Reconnect");
    expect(firstWord(cellOf(html, "Pending bot", "Status"))).toBe("Disconnect");
    expect(html).toContain("Reconnect required");
    expect(html).toContain("Disconnect pending");
  });

  it("stops printing two conditions in one label", () => {
    mocks.machines = [
      machine({
        id: "machine-nokey",
        clientId: "no-usable-key",
        name: "No usable key",
        keys: [{ ...activeKey, revokedAt: "2026-01-03T00:00:00.000Z" }],
      }),
    ];
    mocks.connections = [connection({ hasCredential: false, name: "Personal calendar" })];

    const machines = renderToStaticMarkup(<MachinesTable />);
    const connections = renderToStaticMarkup(<ConnectionsTable />);

    expect(machines).not.toContain("credential missing");
    expect(connections).not.toContain("credential missing");
    // "Ready" named the same healthy state the other two tables call "Enabled".
    expect(connections).not.toContain("Ready");
    expect(machines).not.toContain("—");
    expect(connections).not.toContain("—");
  });

  it("keeps the stored status values the filter sends", () => {
    expect(Object.keys(connectionStatuses)).toEqual([
      "READY",
      "DISABLED",
      "REFRESHING",
      "RECONNECT_REQUIRED",
      "REVOCATION_PENDING",
    ]);
  });
});

describe("one marker for fixture data", () => {
  it("prints the same marker words in every table that marks a row", () => {
    mocks.machines = [
      machine({
        id: "machine-fixture",
        clientId: "dev-expenses-reader",
        name: "Fixture runner",
      }),
    ];
    mocks.providers = [
      provider({ issuer: "https://dev-idp.seibert.localdev", name: "Fixture provider" }),
    ];

    const machines = renderToStaticMarkup(<MachinesTable />);
    const providers = renderToStaticMarkup(<LoginProvidersPage />);

    for (const [html, rowText] of [
      [machines, "Fixture runner"],
      [providers, "Fixture provider"],
    ] as const) {
      const row = rowOf(html, rowText);
      expect(row).toContain('data-fixture="true"');
      expect(textOf(row)).toContain(FIXTURE_LABEL);
      // One marker, one word: not "Test" here and "Test data" beside the row's name.
      expect(textOf(row)).not.toMatch(/Test(?! data)/);
      // The marker carries the one definition, so the legend travels with the row that prints it.
      expect(row).toContain(`title="${FIXTURE_DEFINITION}"`);
      expect(row).toContain(`aria-description="${FIXTURE_DEFINITION}"`);
    }

    // A status column that reports the same condition prints the marker's words, not a third word.
    expect(statusBadge({ state: "test" }).label).toBe(FIXTURE_LABEL);
    expect(statusBadge({ state: "test" }).reason).toBeNull();
  });

  it("carries the one legend with the badge, so every page reaches it", () => {
    expect(FIXTURE_LABEL).toBe("Test data");
    const badge = renderToStaticMarkup(<FixtureBadge />);
    expect(textOf(badge)).toBe(FIXTURE_LABEL);
    expect(badge).toContain(`title="${FIXTURE_DEFINITION}"`);
    expect(badge).toContain(`aria-description="${FIXTURE_DEFINITION}"`);

    // A status column that reports the same condition carries the same legend, so a page with no
    // separate legend still reaches the definition from the row.
    const status = renderToStaticMarkup(<StatusBadge state="test" />);
    expect(textOf(status)).toBe(FIXTURE_LABEL);
    expect(status).toContain(`aria-description="${FIXTURE_DEFINITION}"`);
  });
});

describe("Disabled means switched off on every page", () => {
  it("is the word for exactly one cause", () => {
    const causes = [
      "missing-secret",
      "missing-permission",
      "switched-off",
      "discovery-off",
    ] as const;
    const labels = causes.map((cause) => statusBadge({ state: "disabled", cause }).label);

    expect(labels.filter((label) => label === "Disabled")).toHaveLength(1);
    expect(statusBadge({ state: "disabled", cause: "switched-off" }).label).toBe("Disabled");
  });

  it("names a missing secret Not configured and never calls that row Disabled", () => {
    mocks.providers = [provider({ enabled: false, hasClientSecret: false, name: "Mail" })];
    const html = renderToStaticMarkup(<LoginProvidersPage />);
    const status = textOf(cellOf(html, "Mail", "Status"));
    const credential = textOf(cellOf(html, "Mail", "Credential"));

    expect(status).toContain("Not configured");
    expect(status).not.toContain("Disabled");
    // One fact, stated once: the credential column names what is missing, and the status names the
    // state. The status does not repeat the credential column's fact in a second sentence.
    expect(credential).toBe("Missing");
    expect(status.match(/Not configured/g)).toHaveLength(1);
    expect(textOf(rowOf(html, "Mail")).match(/Missing/g)).toHaveLength(1);
    expect(status).not.toContain("No client secret is stored.");
  });

  it("keeps Disabled for the switched-off row that stores its secret", () => {
    mocks.providers = [provider({ enabled: false, name: "Retired provider" })];
    const html = renderToStaticMarkup(<LoginProvidersPage />);
    const status = textOf(cellOf(html, "Retired provider", "Status"));

    expect(status).toContain("Disabled");
    expect(status).toContain("Switched off by an administrator.");
  });

  it("keeps the connectors and login-providers legend on the same words", () => {
    // Those two surfaces pass a cause sentence through the legacy bridge; the bridge maps it to the
    // shared cause, so the legend sample and the row it explains cannot drift apart.
    const missing = renderToStaticMarkup(
      <SurfaceStatusBadge state="disabled" reason="No client secret is stored." />,
    );
    expect(textOf(missing)).toBe("Not configured");
    expect(missing).not.toContain("Disabled");

    const switchedOff = renderToStaticMarkup(
      <SurfaceStatusBadge state="disabled" reason="Switched off by an administrator." />,
    );
    expect(textOf(switchedOff)).toContain("Disabled");
    expect(textOf(switchedOff)).not.toContain("Not configured");
  });
});

describe("the personal audience is defined where it is printed", () => {
  it("prints the audience sentence in the Type cell and defines Personal in the legend", () => {
    mocks.connections = [
      connection({ accessMode: "OWNER_ONLY", key: null, name: "Personal calendar", useScopes: [] }),
    ];
    const html = renderToStaticMarkup(<ConnectionsTable />);

    expect(textOf(cellOf(html, "Personal calendar", "Type"))).toContain(
      "Only Alice can use it.",
    );
    expect(textOf(html)).toContain("Personal is a connection only its owner can use from Weldall");
    expect(html.includes("Use scopes cell")).toBe(false);
  });
});

/** Text as a reader sees it: tags removed, whitespace collapsed. */
function textOf(html: string): string {
  return [...html.matchAll(/>([^<>]+)</g)]
    .map((match) => match[1])
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function firstWord(html: string): string {
  return textOf(html).split(" ")[0] ?? "";
}

/** Column labels in rendered order, so a cell is read by name rather than by position. */
function headersOf(html: string): string[] {
  return [...html.matchAll(/<th\b[\s\S]*?<\/th>/g)].map((match) => textOf(match[0]));
}

/** One rendered row, found by the text in it. */
function rowOf(html: string, text: string): string {
  const row = html
    .split("<tr")
    .slice(1)
    .find((part) => part.includes(text));
  if (!row) throw new Error(`No table row names ${text}.`);
  return row;
}

/** One cell of a row, read by the column's own label. */
function cellOf(html: string, rowText: string, column: string): string {
  const index = headersOf(html).findIndex((header) => header.startsWith(column));
  if (index < 0) throw new Error(`No ${column} column.`);
  return rowOf(html, rowText).split("<td").slice(1)[index] ?? "";
}

const activeKey = {
  id: "key-1",
  kid: "kid-1",
  publicJwk: { kty: "EC", crv: "P-256", x: "x", y: "y" },
  thumbprint: "thumbprint-1",
  revokedAt: null as string | null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

function machine(
  overrides: { id: string; clientId: string; name: string } & Record<string, unknown>,
) {
  return {
    enabled: true,
    deactivatedAt: null,
    version: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    management: { type: "manual" },
    keys: [activeKey],
    access: { resourceIds: ["resource-1"], resources: [], scopeIds: [], scopes: [] },
    ...overrides,
  };
}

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

function connection(overrides: Partial<ConnectionRow>): ConnectionRow {
  return { ...storedConnection, ...overrides };
}

function provider(overrides: Record<string, unknown>) {
  return {
    id: "00000000-0000-4000-8000-000000000003",
    name: "Company",
    buttonLabel: "Continue with SSO",
    buttonColor: "#2563eb",
    sortOrder: 10,
    issuer: "https://login.acme.com",
    allowedEmailDomains: ["acme.com"],
    enabled: true,
    hasClientSecret: true,
    management: { type: "manual" },
    ...overrides,
  };
}
