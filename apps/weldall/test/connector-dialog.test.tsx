import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectorDialog } from "../src/app/admin/connectors/provider-dialog";
import { GoogleConnectorDialog } from "../src/app/admin/connectors/configuration-page";
import { AtlassianConnectorDialog } from "../src/app/admin/connectors/providers/atlassian-dialog";
import { AtlassianMcpConnectorDialog } from "../src/app/admin/connectors/providers/atlassian-mcp-dialog";
import { MicrosoftConnectorDialog } from "../src/app/admin/connectors/providers/microsoft-dialog";

// Render dialog content without a portal; this is an SSR unit test, not a browser test.
vi.mock("@astryxdesign/core/Dialog", () => ({
  Dialog: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ title }: { title: string }) => <h2>{title}</h2>,
}));
vi.mock("@astryxdesign/core/MultiSelector", () => ({
  MultiSelector: ({
    label,
    hasSearch,
    searchPlaceholder,
  }: {
    label: string;
    hasSearch?: boolean;
    searchPlaceholder?: string;
  }) => (
    <div
      data-selector={label}
      data-searchable={hasSearch ? "true" : "false"}
      data-search-placeholder={searchPlaceholder}
    />
  ),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({ admin: { managed: { saveConnector: { mutationOptions: () => ({}) } } } }),
}));
vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ isPending: false, error: null, mutateAsync: vi.fn() }),
}));
const props = {
  connector: null,
  scopeOptions: [],
  onClose: vi.fn(),
  onDelete: vi.fn(),
  onSaved: vi.fn(),
};

const connectMocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  effectiveScopes: vi.fn(),
  startConnection: vi.fn(),
  headers: { current: new Headers() },
}));
vi.mock("next/headers", () => ({ headers: async () => connectMocks.headers.current }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/connectors" }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: connectMocks.getSession } } }));
vi.mock("@/server/policy/resources", () => ({
  effectiveScopesRequiringSystemScopeFor: connectMocks.effectiveScopes,
}));
vi.mock("@/server/connectors/core/connections", () => ({
  startConnection: connectMocks.startConnection,
}));
vi.mock("@/server/connectors/configuration", () => ({
  listManagedConnectorConfiguration: vi.fn(),
}));
vi.mock("@/server/admin/service", () => ({ isAdminEmail: vi.fn() }));
vi.mock("@/server/audit/service", () => ({
  auditRequestIdentifiers: () => ({ requestId: "request-1" }),
}));
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));

import { ConnectorsNotice, connectConnector } from "../src/app/connectors/page";
import { ConnectorError } from "../src/server/connectors/contracts";
import { WELDALL_ISSUER } from "../src/server/oauth/constants";

describe("connector dialog presentation", () => {
  it("includes local brand marks with the provider selection buttons", () => {
    const html = renderToStaticMarkup(<ConnectorDialog {...props} googleDialog={() => null} />);
    expect(html).toContain("Google Workspace");
    expect(html).toContain("Atlassian Cloud");
    expect(html).toContain("Atlassian MCP");
    expect(html).toContain("Microsoft 365");
    expect(html).toContain('fill="#4285F4"');
    expect(html).toContain('fill="#0052CC"');
    expect(html).toContain('fill="#F25022"');
    expect(html.match(/<svg/g)).toHaveLength(4);
  });
  it("configures MCP without an endpoint, client ID or client secret", () => {
    const html = renderToStaticMarkup(<AtlassianMcpConnectorDialog {...props} />);
    expect(html).toContain("Add Atlassian MCP connector");
    expect(html).toContain('data-selector="Allowed permissions"');
    expect(html).toContain('data-selector="Required Weldall scopes"');
    expect(html).toContain("Connector key");
    expect(html).toContain("Envelope provider");
    expect(html).not.toContain("OAuth client ID");
    expect(html).not.toContain('type="password"');
    expect(html).not.toContain("Endpoint URL");
  });
  it.each([GoogleConnectorDialog, AtlassianConnectorDialog, MicrosoftConnectorDialog])(
    "allows disabled OAuth drafts without a client secret",
    (Component) => {
      const html = renderToStaticMarkup(<Component {...props} />);
      const password = html.match(/<input[^>]*type="password"[^>]*>/)?.[0];
      expect(password).toBeDefined();
      expect(password).not.toContain("required");
      expect(html).toContain("Optional for disabled drafts");
    },
  );
  it("asks for the Microsoft tenant, application and permissions", () => {
    const html = renderToStaticMarkup(<MicrosoftConnectorDialog {...props} />);
    expect(html).toContain("Add Microsoft connector");
    expect(html).toContain("Directory (tenant) ID");
    expect(html).toContain("Application (client) ID");
    for (const label of ["Allowed permissions", "Required Weldall scopes"])
      expect(html).toContain(`data-selector="${label}"`);
    expect(html).not.toContain("Selected by default");
  });
  it("uses the standard labeled textarea without presets or the setup paragraph", () => {
    const html = renderToStaticMarkup(<AtlassianConnectorDialog {...props} />);
    expect(html).toContain("Allowed site cloud IDs");
    expect(html).toContain("Enter one cloud ID per line.");
    expect(html).toContain("<textarea");
    expect(html).toContain('rows="4"');
    expect(html).not.toContain("Cloud preset");
    expect(html).not.toContain("Create a resource-level OAuth");
    expect(html).not.toContain("Register the callback URL");
    expect(html).not.toContain("rounded border p-2");
    expect(html.match(/data-searchable="true"/g)).toHaveLength(2);
    expect(html).toContain('data-selector="Allowed permissions"');
    expect(html).toContain('data-selector="Selected by default"');
    expect(html).toContain('data-search-placeholder="Search permissions..."');
    expect(html).toContain('type="button"');
    expect(html).toContain("Select all");
  });
});

/** The two connectors a reader may act on, so the control and its absence are both visible. */
const connectorRows = [
  {
    key: "calendar",
    name: "Calendar sandbox",
    status: { state: "enabled" as const },
    audience: "Everyone signed in",
    permissions: ["Read and edit events"],
  },
  {
    key: "mail",
    name: "Mail sandbox",
    status: { state: "disabled" as const, reason: "Switched off by an administrator." },
    audience: "Everyone signed in",
    permissions: [],
  },
];

const trustedBrowserHeaders = () => {
  const headers = new Headers();
  headers.set("origin", WELDALL_ISSUER);
  headers.set("sec-fetch-site", "same-origin");
  headers.set("cookie", "signed-session-cookie");
  return headers;
};

const session = { user: { id: "owner", email: "owner@example.com", emailVerified: true } };

describe("connector connect control", () => {
  beforeEach(() => {
    connectMocks.getSession.mockReset().mockResolvedValue(session);
    connectMocks.effectiveScopes.mockReset().mockResolvedValue(["weldall:login"]);
    connectMocks.startConnection.mockReset();
    connectMocks.headers.current = trustedBrowserHeaders();
  });

  it("offers Connect on an enabled connector and nowhere else", () => {
    const html = renderToStaticMarkup(
      <ConnectorsNotice isAdmin={false} connectors={connectorRows} connect={connectConnector} />,
    );
    const rows = html.match(/<li[^>]*>.*?<\/li>/g) ?? [];

    expect(rows).toHaveLength(2);
    expect(rows[0].match(/<button\b/g)).toHaveLength(1);
    expect(rows[1]).not.toContain("<button");
  });

  it("keeps the terminal command as the documented alternative", () => {
    const html = renderToStaticMarkup(
      <ConnectorsNotice isAdmin={true} connectors={connectorRows} connect={connectConnector} />,
    );

    expect(html).toContain("Connect from a terminal");
    expect(html).toContain("The CLI starts the same authorization flow");
    expect(html).toContain(
      "weldall connections connect &lt;connector-key&gt; --name &lt;connection-name&gt;",
    );
  });

  it("starts the existing attempt through the browser session", async () => {
    connectMocks.startConnection.mockResolvedValue({
      id: "attempt",
      setupUrl: `${WELDALL_ISSUER}/connections/setup/attempt`,
    });

    await expect(connectConnector("calendar")).resolves.toEqual({
      setupUrl: `${WELDALL_ISSUER}/connections/setup/attempt`,
    });
    expect(connectMocks.startConnection).toHaveBeenCalledWith({
      actor: expect.objectContaining({
        id: "owner",
        email: "owner@example.com",
        scopeKeys: ["weldall:login"],
      }),
      input: { connector: "calendar", name: "calendar" },
    });
  });

  it("refuses a request whose origin is not the issuer", async () => {
    connectMocks.headers.current.set("origin", "https://evil.example");

    await expect(connectConnector("calendar")).resolves.toEqual({
      error: "Untrusted browser request.",
    });
    expect(connectMocks.startConnection).not.toHaveBeenCalled();
  });

  it("asks for a signed-in account instead of starting without one", async () => {
    connectMocks.getSession.mockResolvedValue(null);

    await expect(connectConnector("calendar")).resolves.toEqual({
      error: "Sign in to Weldall to continue setup.",
    });
    expect(connectMocks.startConnection).not.toHaveBeenCalled();
  });

  it("reports why the attempt did not start", async () => {
    connectMocks.startConnection.mockRejectedValue(
      new ConnectorError("name_exists", "Connection name already exists.", 409),
    );

    await expect(connectConnector("calendar")).resolves.toEqual({
      error: "Connection name already exists.",
    });
  });
});
