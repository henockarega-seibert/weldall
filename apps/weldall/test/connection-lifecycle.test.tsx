import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectionsTable, startReconnect } from "../src/app/admin/connections/connections-table";
import type { ConnectionRow } from "../src/app/admin/connections/connection-view";

const mocks = vi.hoisted(() => ({ connections: [] as unknown[], reconnect: vi.fn() }));

// The browser-session action is a "use server" module; the test drives its contract, not its body.
vi.mock("../src/app/admin/connections/reconnect-action", () => ({
  reconnectConnection: mocks.reconnect,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  redirect: vi.fn(),
  usePathname: () => "/connectors",
}));
vi.mock("nuqs", () => ({
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: () => [{ search: "", status: "", connector: "", access: "" }, vi.fn()],
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === "connections" ? mocks.connections : [],
    isPending: false,
  }),
  useMutation: () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      managed: { connections: { queryOptions: () => ({ queryKey: ["connections"] }) } },
      scopes: { options: { queryOptions: () => ({ queryKey: ["scopes"] }) } },
    },
  }),
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

// /connectors resolves its own session and connector list, so its shell and lookups are stubbed.
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: vi.fn() } } }));
vi.mock("@/server/admin/service", () => ({ isAdminEmail: vi.fn() }));
vi.mock("@/server/connectors/configuration", () => ({
  listManagedConnectorConfiguration: vi.fn(),
}));
vi.mock("@/server/connectors/core/connections", () => ({ startConnection: vi.fn() }));
vi.mock("@/server/policy/resources", () => ({
  effectiveScopesRequiringSystemScopeFor: vi.fn(),
}));
vi.mock("@/server/audit/service", () => ({
  auditRequestIdentifiers: () => ({ requestId: "request-1" }),
}));
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

import { ConnectorsNotice } from "../src/app/connectors/page";

afterEach(() => {
  mocks.connections = [];
  mocks.reconnect.mockReset();
});

/** A personal connection in the state the provider has to repair, owned by a named person. */
const personal: ConnectionRow = {
  id: "connection-1",
  accessMode: "OWNER_ONLY",
  enabled: true,
  hasCredential: true,
  readiness: "RECONNECT_REQUIRED",
  key: null,
  useScopes: [],
  capabilities: ["http"],
  ownerId: "owner-1",
  connectorId: "connector-1",
  connectorKey: "workspace",
  name: "Team calendar",
  accountId: "provider-account",
  accountName: "alice@example.com",
  owner: { name: "Alice", email: "alice@example.com" },
  connectorEnabled: true,
  status: "RECONNECT_REQUIRED",
  version: 1,
  selectedScopes: ["identity"],
  grantedScopes: ["identity"],
  scopeLabels: { identity: "Identify your account" },
  requestCount: 3,
  revocationError: null,
  lastUsedAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
};

/** One enabled connector, the shape the page body receives from its server component. */
const connector = {
  key: "calendar",
  name: "Calendar sandbox",
  status: { state: "enabled" as const },
  audience: "Everyone signed in",
  permissions: ["Read and edit events"],
};

/** The visible text of a fragment, with the tags stripped and entities decoded. */
function textOf(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** Everything a reader sees without opening a disclosure. */
function withoutDisclosures(html: string): string {
  return html.replace(/<details\b[\s\S]*?<\/details>/g, "");
}

/** The one button whose own text is exactly "Reconnect", so a badge or a filter option cannot match. */
function reconnectAction(html: string): string | undefined {
  return [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].find(
    (match) => textOf(match[1] ?? "") === "Reconnect",
  )?.[0];
}

describe("the words the connection columns print", () => {
  it("defines Personal, Owner only and the Audience sentence where a reader meets them", () => {
    mocks.connections = [personal];
    const html = renderToStaticMarkup(<ConnectionsTable />);
    const summary = textOf(html.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/)?.[1] ?? "");

    // The definitions sit in the line the reader sees without opening the disclosure.
    expect(summary).toContain("Personal is a connection only its owner can use from Weldall");
    expect(summary).toContain("Owner only is the Use scopes cell of such a connection");
    expect(summary).toContain(
      "the Audience cell names the owner as the only person who can use it",
    );

    // And the words the definitions name are the words the cells print.
    const cells = html.match(/<td\b[^>]*>[\s\S]*?<\/td>/g) ?? [];
    expect(textOf(cells[1] ?? "")).toBe("Personal");
    expect(textOf(cells[4] ?? "")).toBe("Only Alice can use it.");
    expect(textOf(cells[5] ?? "")).toBe("Owner only");
  });
});

describe("the reconnect row action", () => {
  it("offers it on the row whose status says Reconnect required", () => {
    mocks.connections = [personal];
    const html = renderToStaticMarkup(<ConnectionsTable />);

    expect(reconnectAction(html)).toBeDefined();
    // The row keeps its own link, so the action is an addition and not a replacement.
    expect(html).toContain('href="/admin/connections/connection-1"');
  });

  it("offers no reconnect action on a row in another state", () => {
    mocks.connections = [{ ...personal, status: "READY", readiness: "READY" }];
    const html = renderToStaticMarkup(<ConnectionsTable />);

    expect(reconnectAction(html)).toBeUndefined();
  });

  it("offers no reconnect action on a row that reads Missing", () => {
    // A row with no stored credential is filtered and labelled as Missing, so reconnecting it
    // would offer a repair the row does not name.
    mocks.connections = [{ ...personal, hasCredential: false }];
    const html = renderToStaticMarkup(<ConnectionsTable />);

    expect(reconnectAction(html)).toBeUndefined();
  });

  it("hands the row to the existing reconnect action and opens its setup page", async () => {
    const setupUrl = "https://weldall.example.com/connectors/setup/attempt-1";
    mocks.reconnect.mockResolvedValueOnce({ setupUrl });
    const assign = vi.fn();

    await startReconnect("connection-1", assign);

    expect(mocks.reconnect).toHaveBeenCalledWith("connection-1");
    expect(assign).toHaveBeenCalledWith(setupUrl);
  });

  it("keeps the reader on the page when the action answers with a sentence", async () => {
    const sentence = "Only the person who created this connection can reconnect it.";
    mocks.reconnect.mockResolvedValueOnce({ error: sentence });
    const assign = vi.fn();

    const result = await startReconnect("connection-1", assign);

    expect(result).toEqual({ error: sentence });
    expect(assign).not.toHaveBeenCalled();
  });
});

describe("the connectors page consent copy", () => {
  it("tells the person connecting what a connection lets Weldall reach", () => {
    const html = renderToStaticMarkup(
      <ConnectorsNotice isAdmin={false} connectors={[connector]} />,
    );
    const visible = textOf(withoutDisclosures(html));

    expect(visible).toContain("You connect your own account to a connector");
    expect(visible).toContain(
      "It lets Weldall reach that service as you, for the permissions you approve on that screen, until you disconnect.",
    );
    expect(visible).toContain("What it creates is a personal connection");
    // The integrator framing that used to open the page is gone.
    expect(visible).not.toContain("provider tokens never reach the CLI");
  });

  it("keeps the scope-set and terminal text behind the disclosure", () => {
    const html = renderToStaticMarkup(
      <ConnectorsNotice isAdmin={false} connectors={[connector]} />,
    );
    const disclosure = html.match(/<details\b[\s\S]*?<\/details>/)?.[0] ?? "";
    const visible = textOf(withoutDisclosures(html));

    expect(disclosure).toContain("For integrators");
    expect(textOf(disclosure)).toContain(
      "weldall:mcp together with all of its Weldall use scopes is the scope set that grants use",
    );
    expect(textOf(disclosure)).toContain("Connect from a terminal");
    expect(visible).not.toContain("weldall:mcp");
    expect(visible).not.toContain("Connect from a terminal");
  });
});
