import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EnvelopeProviderField } from "../src/app/admin/connectors/envelope-provider-field";
import {
  connectorAudience,
  connectorStatus,
  ManagedConfiguration,
} from "../src/app/admin/connectors/configuration-page";
import { ConnectionsTable } from "../src/app/admin/connections/connections-table";
import type { ConnectionRow } from "../src/app/admin/connections/connection-view";
import ConnectorsPage, {
  connectorAudience as publicConnectorAudience,
  connectorStatus as publicConnectorStatus,
} from "../src/app/connectors/page";

// Render the selector contract as native HTML so every option is inspectable without a portal.
vi.mock("@astryxdesign/core/Selector", () => ({
  Selector: ({
    label,
    isDisabled,
    value,
    options,
  }: {
    label: string;
    isDisabled: boolean;
    value: string;
    options: { value: string; label: string; disabled?: boolean }[];
  }) => (
    <select aria-label={label} disabled={isDisabled} defaultValue={value}>
      {options.map((option) => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}));
const mocks = vi.hoisted(() => ({
  connectors: [] as unknown[],
  publicConnectors: [] as unknown[],
  connections: [] as unknown[],
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data:
      queryKey[0] === "scopes"
        ? []
        : queryKey[0] === "connections"
          ? mocks.connections
          : { connectors: mocks.connectors },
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
        connections: {
          queryOptions: () => ({ queryKey: ["connections"] }),
          queryKey: () => [],
        },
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
// The public page reads its session, its connector list and its shell on the server.
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: () => "/connectors",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("nuqs", () => ({
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: () => [{ search: "", status: "", connector: "", access: "" }, vi.fn()],
}));
vi.mock("@/server/auth/auth", () => ({
  auth: { api: { getSession: async () => ({ user: { email: "admin@example.com" } }) } },
}));
vi.mock("@/server/admin/service", () => ({ isAdminEmail: async () => true }));
vi.mock("@/server/connectors/configuration", () => ({
  listManagedConnectorConfiguration: async () => ({ connectors: mocks.publicConnectors }),
}));
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: ReactNode }) => <main>{children}</main>,
}));

afterEach(() => {
  mocks.connectors = [];
  mocks.publicConnectors = [];
  mocks.connections = [];
});

function connector(id: string, name: string, requiredScopes: string[], enabled = true) {
  return {
    id,
    version: 1,
    config: {
      key: id,
      name,
      type: "google",
      enabled,
      envelopeProvider: "LOCAL_ENV",
      requiredScopes,
      provider: {
        clientId: "client",
        allowedScopes: ["https://www.googleapis.com/auth/gmail.readonly"],
        defaultScopes: [],
      },
    },
    capabilities: ["http"],
    staticProvisioning: false,
    managed: false,
    secretConfigured: true,
  };
}

/** The same connector as the public page receives it from the configuration query. */
function publicConnector(id: string, name: string, requiredScopes: string[], enabled = true) {
  return { config: connector(id, name, requiredScopes, enabled).config, secretConfigured: true };
}

/** Rows for one permission-gated connector and one that requires no permission. */
function renderConnectors() {
  mocks.connectors = [
    connector("connector-mail", "Support mailbox connector", ["weldall:mail:send"]),
    connector("connector-calendar", "Calendar sandbox", []),
  ];
  return renderToStaticMarkup(<ManagedConfiguration />);
}

async function renderPublicConnectors() {
  return renderToStaticMarkup(await ConnectorsPage());
}

/** Visible text of the Audience column, one entry per row, in render order. */
function audienceCells(html: string) {
  const audienceColumn = [...html.matchAll(/<th\b([^>]*)>/g)].findIndex((match) =>
    (match[1] ?? "").includes('aria-label="Audience"'),
  );
  if (audienceColumn < 0) throw new Error("no Audience column");
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((row) => [
      ...(row[1] ?? "").matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/g),
    ])
    .filter((cells) => cells.length > 1 && /scope="row"/.test(cells[0]?.[0] ?? ""))
    .map((cells) => text(cells[audienceColumn]?.[1] ?? ""));
}

/** Every column name a table announces, in render order. */
function headers(html: string) {
  return [...html.matchAll(/<th\b[^>]*aria-label="([^"]*)"/g)].map((match) => match[1] ?? "");
}

/** The public page's connector rows, one string of visible text per connector. */
function publicRows(html: string) {
  return [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((match) => text(match[1] ?? ""));
}

function text(html: string) {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function regionAttributes(html: string) {
  const attributes = [...html.matchAll(/<div\b([^>]*)>/g)]
    .map((match) => match[1] ?? "")
    .find((candidate) => candidate.includes('role="region"'));
  if (attributes === undefined) throw new Error("no table region");
  return (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1];
}

/** One connection whose requested permission set is not the set the provider granted. */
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
  connectorKey: "google-mail",
  name: "Support inbox",
  accountId: "provider-account",
  accountName: "support@example.com",
  owner: { name: "Omar Haddad", email: "omar@example.com" },
  connectorEnabled: true,
  status: "READY",
  version: 1,
  selectedScopes: ["mail:send", "mail:read"],
  grantedScopes: ["mail:read"],
  scopeLabels: { "mail:send": "Send mail", "mail:read": "Read mail" },
  requestCount: 0,
  revocationError: null,
  management: { type: "manual" },
  lastUsedAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
};

describe("envelope provider selector", () => {
  it("offers both providers without deployment configuration", () => {
    const html = renderToStaticMarkup(<EnvelopeProviderField existing={false} value="LOCAL_ENV" />);
    expect(html).toContain('value="LOCAL_ENV" selected=""');
    expect(html).toContain('value="OPENBAO"');
    expect(html).not.toContain('value="OPENBAO" disabled');
    expect(html).not.toContain("Upcoming");
    expect(html).not.toContain('<select aria-label="Envelope provider" disabled');
  });
  it("shows the selected provider read-only on edit", () => {
    const html = renderToStaticMarkup(<EnvelopeProviderField existing value="OPENBAO" />);
    expect(html).toContain('<select aria-label="Envelope provider" disabled=""');
    expect(html).toContain('value="OPENBAO" selected=""');
  });
});

describe("connector audience", () => {
  it("prints the permission set a gated connector requires and who is signed in for an ungated one", () => {
    const html = renderConnectors();
    expect(html).toContain('aria-label="Audience"');
    // The table sorts by connector name, so the two audiences are compared as a set.
    expect(audienceCells(html).sort()).toEqual([
      "Anyone holding weldall:mail:send can use it",
      "Everyone signed in",
    ]);
    expect(html).not.toContain("All users");
    expect(html).not.toMatch(/\d+ required/);
  });

  it("states the number of people holding the required set when the count is available", () => {
    expect(connectorAudience({ requiredScopes: ["weldall:mail:send"], holders: 3 })).toBe(
      "Anyone holding weldall:mail:send can use it (3 people)",
    );
    expect(connectorAudience({ requiredScopes: ["weldall:mail:send"], holders: 1 })).toBe(
      "Anyone holding weldall:mail:send can use it (1 person)",
    );
    expect(connectorAudience({ requiredScopes: ["weldall:mail:send"] })).toBe(
      "Anyone holding weldall:mail:send can use it",
    );
    expect(connectorAudience({ requiredScopes: [], holders: 0 })).toBe("Everyone signed in");
  });

  it("derives one sentence from one grant on the admin page and on the public page", () => {
    for (const requiredScopes of [[], ["weldall:mail:send"], ["weldall:mail:send", "weldall:x"]])
      expect(publicConnectorAudience(requiredScopes)).toBe(connectorAudience({ requiredScopes }));
  });

  it("prints on each public row the sentence the admin table prints for the same connector", async () => {
    const adminAudiences = audienceCells(renderConnectors()).sort();
    mocks.publicConnectors = [
      publicConnector("connector-mail", "Support mailbox connector", ["weldall:mail:send"]),
      publicConnector("connector-calendar", "Calendar sandbox", []),
    ];
    const rows = publicRows(await renderPublicConnectors());

    expect(adminAudiences).toEqual([
      "Anyone holding weldall:mail:send can use it",
      "Everyone signed in",
    ]);
    expect(rows).toHaveLength(2);
    for (const sentence of adminAudiences)
      expect(rows.some((row) => row.includes(sentence))).toBe(true);
  });
});

describe("connectors table name", () => {
  it("wraps the table in the shared named region and announces the row count", () => {
    const html = renderConnectors();
    const region = regionAttributes(html);

    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("Connectors table");
    expect(region("tabindex")).toBe("0");
    expect(html).toMatch(/<table[^>]*aria-label="Connectors table"/);
    expect(html).not.toContain('role="group" aria-label="Connectors table"');
    expect(text(html)).toContain("2 connectors in total.");
  });
});

describe("connector state", () => {
  it("uses the shared status component on both pages and states the cause beside the word", async () => {
    const off = {
      ...connector("connector-mail", "Support mailbox connector", [], false),
      secretConfigured: false,
    };
    mocks.connectors = [connector("connector-calendar", "Calendar sandbox", []), off];
    mocks.publicConnectors = [
      publicConnector("connector-calendar", "Calendar sandbox", []),
      { config: off.config, secretConfigured: false },
    ];

    const adminHtml = renderToStaticMarkup(<ManagedConfiguration />);
    const publicHtml = await renderPublicConnectors();
    for (const html of [adminHtml, publicHtml]) {
      expect(html).toContain('data-status="enabled"');
      expect(html).toContain('data-status="disabled"');
      expect(html).toContain('data-shape="off"');
      expect(text(html)).toContain("No client secret is stored.");
    }
  });

  it("derives the same status and the same cause on both pages", () => {
    for (const enabled of [true, false])
      for (const secretConfigured of [true, false])
        for (const secretRequired of [true, false])
          expect(publicConnectorStatus({ enabled, secretConfigured, secretRequired })).toEqual(
            connectorStatus({ enabled, secretConfigured, secretRequired }),
          );
  });
});

describe("permission columns", () => {
  it("names the connector column for what it can request, never the granted set", () => {
    const columns = headers(renderConnectors());

    expect(columns).toContain("Permissions it can request");
    expect(columns).not.toContain("Permissions");
    expect(columns).not.toContain("Granted permissions (Reaches)");
  });

  it("labels the connection permission columns requested and granted", () => {
    mocks.connections = [connection];
    expect(headers(renderToStaticMarkup(<ConnectionsTable />))).toEqual(
      expect.arrayContaining(["Requested permissions", "Granted permissions (Reaches)"]),
    );
  });

  it("marks a requested permission the provider did not grant", () => {
    mocks.connections = [connection];
    expect(text(renderToStaticMarkup(<ConnectionsTable />))).toContain("Not granted: Send mail");
  });

  it("marks a granted permission that was never requested", () => {
    mocks.connections = [
      { ...connection, selectedScopes: ["mail:read"], grantedScopes: ["mail:read", "mail:send"] },
    ];
    expect(text(renderToStaticMarkup(<ConnectionsTable />))).toContain(
      "Granted, not requested: Send mail",
    );
  });

  it("marks nothing when the two sets agree", () => {
    mocks.connections = [{ ...connection, grantedScopes: ["mail:send", "mail:read"] }];
    const agreed = text(renderToStaticMarkup(<ConnectionsTable />));

    expect(agreed).toContain("Send mail, Read mail");
    expect(agreed).not.toContain("Not granted:");
    expect(agreed).not.toContain("Granted, not requested:");
  });
});
