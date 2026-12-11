import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectionsTable } from "../src/app/admin/connections/connections-table";
import {
  filterConnections,
  type ConnectionRow,
} from "../src/app/admin/connections/connection-view";
import { ConnectionSummary } from "../src/app/admin/connections/connection-detail";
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
const storageSentence =
  "Weldall encrypts every connection credential at rest and keeps the wrapping key outside the database: Local environment key wraps it with the deployment's WELDALL_CONNECTOR_KEK variable, OpenBao wraps it with one Transit key per connector, and Weldall rotates neither.";

describe("connections table", () => {
  it("names the Type column and explains every status and access type", () => {
    mocks.connections = [connection];
    const html = renderToStaticMarkup(<ConnectionsTable />);
    const headers = [...html.matchAll(/<th\b[\s\S]*?<\/th>/g)].map((match) => match[0]);
    expect(headers.some((header) => header.includes("Type"))).toBe(true);
    expect(headers.some((header) => header.includes("Owner"))).toBe(false);
    expect(headers.some((header) => header.includes("Credential manager"))).toBe(false);
    expect(html).toContain("Connection status legend");
    expect(html).toContain("Connection type legend");
    expect(html).toContain(
      "The credential is stored and the provider has not asked for a reconnect.",
    );
    expect(html).toContain(
      "The provider rejected the credential, so the owner has to connect again.",
    );
    expect(html).toContain("Access is withdrawn and provider revocation is not confirmed yet.");
    const text = readableText(html);
    expect(text).toContain("Missing credential: Weldall stores no credential for this connection.");
    expect(text).toContain(
      "Turned off: an administrator or the owner switched this connection off.",
    );
    expect(text).toContain(
      "Personal: only the owner can use it from Weldall. The provider account it reaches can still be a mailbox or calendar that other people read outside Weldall.",
    );
    expect(text).not.toContain("the person who connects a provider account is the only one");
    expect(text).toContain("Shared: an administrator creates it with a stable identifier");
    expect(text).toContain("anyone holding all of its Weldall use scopes can use it.");
    expect(text).toContain("not where its credential is stored");
  });
  it("states the storage model once with both key types on each page", () => {
    mocks.connections = [connection];
    for (const html of [
      renderToStaticMarkup(<ConnectionsTable />),
      renderToStaticMarkup(<ManagedConfiguration />),
    ]) {
      const text = readableText(html);
      expect(text).toContain(storageSentence);
      expect(text.split("Weldall encrypts every connection credential at rest")).toHaveLength(2);
    }
  });
  it("names each connection link after the account the row shows", () => {
    const scoped: ConnectionRow = {
      ...connection,
      id: "connection-3",
      accessMode: "SCOPED",
      key: "production-bot",
      name: "Production bot",
      accountName: "svc-bot@example.com",
      useScopes: ["jira:shared"],
    };
    mocks.connections = [connection, scoped];
    const html = renderToStaticMarkup(<ConnectionsTable />);
    expect(html).toContain('aria-label="Open Work calendar (account@example.com)"');
    expect(html).toContain('aria-label="Open Production bot (production-bot)"');
  });
  it("states what each row reaches and who can use it, so a shared mailbox cannot read as one person's", () => {
    const supportInbox: ConnectionRow = {
      ...connection,
      id: "dev-connection-omar-support",
      name: "support-inbox",
      accountName: "support@example.com",
      connectorKey: "google-mail",
      owner: { name: "Omar Haddad", email: "omar@example.com" },
      selectedScopes: ["identity", "mail:read", "mail:send"],
      grantedScopes: ["identity", "mail:read", "mail:send"],
      scopeLabels: {
        identity: "Identify your account",
        "mail:read": "Read team mail",
        "mail:send": "Send mail as you",
      },
    };
    const scoped: ConnectionRow = {
      ...connection,
      id: "connection-3",
      accessMode: "SCOPED",
      key: "production-bot",
      name: "Production bot",
      useScopes: ["jira:shared", "mail:shared"],
    };
    mocks.connections = [supportInbox, scoped];
    const html = renderToStaticMarkup(<ConnectionsTable />);
    const headers = [...html.matchAll(/<th\b[\s\S]*?<\/th>/g)].map((match) => match[0]);
    expect(headers.some((header) => header.includes("Granted scopes"))).toBe(true);
    expect(headers.some((header) => header.includes("Type"))).toBe(true);
    expect(headers.some((header) => header.includes("Audience"))).toBe(false);
    const text = readableText(html);
    expect(text).toContain("support@example.com");
    expect(text).toContain("Identify your account, Read team mail, Send mail as you");
    expect(text).toContain("Only Omar Haddad can use it.");
    expect(text).toContain("Anyone holding jira:shared, mail:shared can use it.");
  });
  it("keeps the scope ID when the provider supplies no label and says when no permission is held", () => {
    const unlabeled: ConnectionRow = {
      ...connection,
      grantedScopes: ["custom:permission"],
      scopeLabels: {},
    };
    const credentialless: ConnectionRow = {
      ...connection,
      id: "connection-4",
      hasCredential: false,
      grantedScopes: [],
      scopeLabels: {},
    };
    mocks.connections = [unlabeled, credentialless];
    const text = readableText(renderToStaticMarkup(<ConnectionsTable />));
    expect(text).toContain("custom:permission");
    expect(text).toContain("No scopes recorded");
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

/** Text as a reader sees it: tags removed, entities decoded, whitespace collapsed. */
function readableText(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
