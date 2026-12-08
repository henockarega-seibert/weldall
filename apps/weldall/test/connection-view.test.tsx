import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectionsTable } from "../src/app/admin/connections/connections-table";
import {
  filterConnections,
  type ConnectionRow,
} from "../src/app/admin/connections/connection-view";
import { ConnectionSummary } from "../src/app/admin/connections/connection-detail";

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
}));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      managed: {
        configuration: { queryOptions: () => ({ queryKey: ["configuration"] }) },
        connections: { queryOptions: () => ({ queryKey: ["connections"] }) },
      },
    },
  }),
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

afterEach(() => {
  mocks.connections = [];
  mocks.connectors = [];
});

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
  selectedScopes: ["identity", "calendar:read"],
  grantedScopes: ["identity", "calendar:read", "mail:read"],
  scopeLabels: {
    identity: "Identify your account",
    "calendar:read": "Read team calendars",
    "mail:read": "Read team mail",
  },
  requestCount: 42,
  revocationError: null,
  lastUsedAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
};
const second: ConnectionRow = {
  ...connection,
  id: "connection-2",
  name: "Mail",
  connectorKey: "personal",
  status: "RECONNECT_REQUIRED",
  owner: { name: "Bob", email: "bob@example.com" },
};
const clear = { search: "", status: "", connector: "", access: "" };

describe("connections table", () => {
  it("names the owner column, explains every status and states where credentials are stored", () => {
    mocks.connections = [connection];
    mocks.connectors = [{ config: { key: "workspace", envelopeProvider: "OPENBAO" } }];
    const html = renderToStaticMarkup(<ConnectionsTable />);
    const headers = [...html.matchAll(/<th\b[\s\S]*?<\/th>/g)].map((match) => match[0]);
    expect(headers.some((header) => header.includes("Owner"))).toBe(true);
    expect(headers.some((header) => header.includes("Credential manager"))).toBe(false);
    expect(html).toContain("Connection status legend");
    expect(html).toContain(
      "The credential is stored and the provider has not asked for a reconnect.",
    );
    expect(html).toContain(
      "The provider rejected the credential, so the owner has to connect again.",
    );
    expect(html).toContain("Access is withdrawn and provider revocation is not confirmed yet.");
    expect(html).toContain("workspace uses an OpenBao transit key");
    expect(html).toContain("not where its credential is stored");
  });
  it("states the storage without naming a connector when no connector list is loaded", () => {
    mocks.connections = [connection];
    const html = renderToStaticMarkup(<ConnectionsTable />);
    expect(html).toContain("Credentials are stored encrypted at rest in Weldall.");
    expect(html).toContain("The Owner column names the person responsible for a connection");
  });
});

describe("connection overview filters", () => {
  it.each(["  ALICE  ", "alice@example.com", "Work calendar", "workspace"])(
    "finds metadata by %s",
    (search) => {
      expect(filterConnections([connection, second], { ...clear, search })).toEqual([connection]);
    },
  );
  it("searches the provider account as well as the Weldall owner", () => {
    expect(filterConnections([connection], { ...clear, search: "account@example.com" })).toEqual([
      connection,
    ]);
  });
  it("combines status and connector filters and resets to all rows", () => {
    const rows = [connection, second];
    expect(filterConnections(rows, { ...clear, status: "READY", connector: "workspace" })).toEqual([
      connection,
    ]);
    expect(filterConnections(rows, { ...clear, status: "READY", connector: "personal" })).toEqual(
      [],
    );
    expect(filterConnections(rows, { ...clear, status: "RECONNECT_REQUIRED" })).toEqual([second]);
    expect(filterConnections(rows, clear)).toEqual(rows);
  });
  it("handles missing owner names and unmatched searches", () => {
    const unnamed = { ...connection, owner: { ...connection.owner, name: null } };
    expect(filterConnections([unnamed], { ...clear, search: "alice@example.com" })).toEqual([
      unnamed,
    ]);
    expect(filterConnections([unnamed], { ...clear, search: "absent" })).toEqual([]);
  });
});

describe("connection detail rendering", () => {
  it("renders shared metadata without claiming verified grants and composes access filters", () => {
    const shared: ConnectionRow = {
      ...connection,
      accessMode: "SCOPED",
      key: "production-bot",
      useScopes: ["jira:shared"],
    };
    expect(
      filterConnections([connection, shared], {
        ...clear,
        access: "SCOPED",
        search: "production-bot",
        status: "READY",
        connector: "workspace",
      }),
    ).toEqual([shared]);
    expect(filterConnections([shared], { ...clear, search: "jira:shared" })).toEqual([shared]);
    expect(filterConnections([connection, shared], { ...clear, access: "OWNER_ONLY" })).toEqual([
      connection,
    ]);
    const html = renderToStaticMarkup(<ConnectionSummary connection={shared} />);
    expect(html).toContain("Shared");
    expect(html).not.toContain(shared.accountName);
    expect(html).toContain("production-bot");
    expect(html).toContain("Credential manager");
    expect(html).toContain("jira:shared");
    expect(html).toContain("Connection identifier");
    expect(html).toContain("Token permissions are managed in Atlassian");
    expect(html).not.toContain("Configured permissions");
    expect(html).not.toContain("Selected permissions");
    expect(html).not.toContain("Granted permissions");
  });
  it("shows Disabled distinctly from Reconnect required", () => {
    const disabled: ConnectionRow = {
      ...connection,
      accessMode: "SCOPED",
      key: "bot",
      status: "DISABLED",
    };
    const html = renderToStaticMarkup(<ConnectionSummary connection={disabled} />);
    expect(html).toContain("Disabled");
    expect(html).toContain("No access is currently available");
    expect(html).not.toContain("Reconnect required");
    expect(filterConnections([connection, disabled], { ...clear, status: "DISABLED" })).toEqual([
      disabled,
    ]);
  });
  it("shows identity, usage and distinct selected/granted permissions", () => {
    const html = renderToStaticMarkup(<ConnectionSummary connection={connection} />);
    expect(html).toContain("Work calendar");
    expect(html).toContain('href="/admin/users/owner-1"');
    expect(html).toContain("account@example.com");
    expect(html).toContain("Provider account ID");
    expect(html).toContain("Request dispatches");
    expect(html).toContain("42");
    expect(html).toContain("Never");
    expect(html).toContain("Selected permissions (2)");
    expect(html).toContain("Granted permissions (3)");
    expect(html).toContain("Read team calendars");
    expect(html).toContain("Read team mail");
    expect(html).not.toContain("Google");
  });
  it("uses provider-supplied labels even for familiar scope IDs and preserves unlabeled IDs", () => {
    const html = renderToStaticMarkup(
      <ConnectionSummary
        connection={{
          ...connection,
          selectedScopes: ["openid", "custom:permission"],
          grantedScopes: ["openid", "custom:permission"],
          scopeLabels: { openid: "Provider-supplied identity label" },
        }}
      />,
    );
    expect(html).toContain("Provider-supplied identity label");
    expect(html).toContain("custom:permission");
    expect(html).not.toContain("Identify your Google account");
  });
  it("shows unavailable access and disconnect warnings without granting actions", () => {
    const html = renderToStaticMarkup(
      <ConnectionSummary
        connection={{
          ...connection,
          status: "REVOCATION_PENDING",
          connectorEnabled: false,
          revocationError: "Provider revocation unconfirmed",
        }}
      />,
    );
    expect(html).toContain("Disconnect pending");
    expect(html).toContain("Connector disabled");
    expect(html).toContain("No access is currently available");
    expect(html).toContain("Provider revocation unconfirmed");
    expect(html).not.toContain("<button");
  });
});
